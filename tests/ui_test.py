"""4단계 브라우저 검증: 430x764 모바일 뷰포트에서 실제 조작.

치비 도트 스프라이트 로드 · 상점 잠금 · 이자 표시 · 4라운드 기연 · 붓글씨 컷인 ·
콘솔 에러 0 · 문서/프레임 오버플로 0을 확인한다."""
import os, threading, functools, http.server, socketserver, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, '..', 'dist')
SHOTS = os.environ.get('SHOTS_DIR', os.path.join(HERE, '..', 'tmp')) + os.sep
os.makedirs(SHOTS, exist_ok=True)
failures = []
logs = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def serve():
    handler = functools.partial(Quiet, directory=DIST)
    httpd = Server(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd.server_address[1]


def check(name, cond, detail=''):
    if cond:
        print(f'  ok   {name}')
    else:
        failures.append(name)
        print(f'  FAIL {name} {detail}')


def overflow(page):
    return page.evaluate("""() => {
      const de = document.documentElement;
      const f = document.querySelector('.game-frame').getBoundingClientRect();
      return {
        docScroll: [de.scrollWidth, de.scrollHeight],
        win: [innerWidth, innerHeight],
        frame: [Math.round(f.left), Math.round(f.top), Math.round(f.width), Math.round(f.height)],
        docOverflow: de.scrollWidth > innerWidth + 0.5 || de.scrollHeight > innerHeight + 0.5,
        frameOverflow: f.right > innerWidth + 0.5 || f.bottom > innerHeight + 0.5,
      };
    }""")


def main():
    port = serve()
    env = dict(os.environ)
    # 리눅스 CI처럼 Chromium 시스템 라이브러리를 따로 둔 환경에서만 지정한다.
    extra_libs = os.environ.get('PLAYWRIGHT_LD_LIBRARY_PATH')
    if extra_libs:
        env['LD_LIBRARY_PATH'] = extra_libs
    with sync_playwright() as p:
        browser = p.chromium.launch(env=env)
        ctx = browser.new_context(viewport={'width': 430, 'height': 764}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.on('console', lambda m: logs.append((m.type, m.text)) if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
        url = f'http://127.0.0.1:{port}/?seed=1234'
        page.goto(url, wait_until='networkidle')
        page.wait_for_timeout(500)

        print('\n[1] 초기 정비 화면')
        check('프레임 430x764', page.locator('.game-frame').bounding_box()['width'] <= 430.5)
        check('초기 골드 10', page.locator('#gold-value').inner_text().strip() == '10')
        check('라운드 1', '1' in page.locator('.hud-round').inner_text())
        ov = overflow(page)
        check('오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        check('골드 카드에 이자 표시', '이자 +1' in page.locator('#interest-value').inner_text(),
              page.locator('#interest-value').inner_text())

        sprites = page.evaluate("""() => {
          const imgs = Array.from(document.querySelectorAll('img.sp'));
          return imgs.map(i => ({src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0,
                                 w: i.naturalWidth, h: i.naturalHeight}));
        }""")
        check('치비 도트 스프라이트 렌더', len(sprites) >= 6, str(len(sprites)))
        check('스프라이트 전부 로드(naturalWidth>0)',
              len(sprites) > 0 and all(s['ok'] for s in sprites),
              str([s for s in sprites if not s['ok']])[:200])
        check('스프라이트 원본 128px', all(s['w'] == 128 and s['h'] == 128 for s in sprites),
              str({(s['w'], s['h']) for s in sprites}))
        check('상점 카드에 스프라이트', page.locator('.shop-card img.sp').count() == 4,
              str(page.locator('.shop-card img.sp').count()))
        check('상점 잠금 버튼', page.locator('[data-act="shop-lock"]').count() == 1)
        check('잠금 해제 상태 라벨', '잠금' in page.locator('[data-act="shop-lock"]').inner_text())
        page.screenshot(path=SHOTS + 'ui-01-prep.png')

        print('\n[2] 상점 4칸 구매')
        for i in range(4):
            page.locator(f'[data-shop="{i}"]').click()
            page.wait_for_timeout(120)
        check('대기석 4칸 채움', page.locator('.bench-slot.bench-filled').count() == 4,
              str(page.locator('.bench-slot.bench-filled').count()))
        check('골드 차감', int(page.locator('#gold-value').inner_text()) < 10,
              page.locator('#gold-value').inner_text())
        check('상점 카드 sold 표시', page.locator('.shop-card.shop-sold').count() == 4)
        page.screenshot(path=SHOTS + 'ui-02-bought.png')

        print('\n[3] 탭 선택 → 빈 칸 이동')
        page.locator('[data-bench="0"]').click()
        page.wait_for_timeout(150)
        check('선택 액션 바 표시', page.locator('.action-bar').count() == 1)
        check('판매 버튼 표시', page.locator('[data-act="sell"]').count() == 1)
        page.screenshot(path=SHOTS + 'ui-03-selected.png')
        page.locator('.board-ally [data-cell="13"]').click()
        page.wait_for_timeout(150)
        check('진형에 1명 배치', page.locator('.board-ally .cell-filled').count() == 1)
        check('출전 표시 갱신', '1/3' in page.locator('.zone-ally .zone-meta').inner_text(),
              page.locator('.zone-ally .zone-meta').inner_text())

        print('\n[4] 드래그로 대기석 → 진형')
        src = page.locator('[data-bench="1"]').bounding_box()
        dst = page.locator('.board-ally [data-cell="12"]').bounding_box()
        page.mouse.move(src['x'] + src['width'] / 2, src['y'] + src['height'] / 2)
        page.mouse.down()
        for step in range(1, 9):
            page.mouse.move(src['x'] + (dst['x'] - src['x']) * step / 8 + 4,
                            src['y'] + (dst['y'] - src['y']) * step / 8 + 4)
            page.wait_for_timeout(20)
        page.mouse.up()
        page.wait_for_timeout(250)
        check('드래그 배치 성공', page.locator('.board-ally .cell-filled').count() == 2,
              str(page.locator('.board-ally .cell-filled').count()))
        page.screenshot(path=SHOTS + 'ui-04-dragged.png')

        print('\n[5] 진형 안에서 드래그 이동')
        src = page.locator('.board-ally [data-cell="13"]').bounding_box()
        dst = page.locator('.board-ally [data-cell="14"]').bounding_box()
        page.mouse.move(src['x'] + src['width'] / 2, src['y'] + src['height'] / 2)
        page.mouse.down()
        page.mouse.move(dst['x'] + dst['width'] / 2, dst['y'] + dst['height'] / 2, steps=10)
        page.mouse.up()
        page.wait_for_timeout(250)
        check('이동 후에도 2명', page.locator('.board-ally .cell-filled').count() == 2)
        check("대상 칸에 유닛", page.locator(".board-ally [data-cell=\"14\"].cell-filled").count() == 1)

        print('\n[6] 비무 시작 → 자동 전투')
        page.locator('[data-act="start"]').click()
        page.wait_for_timeout(400)
        check('비무 페이즈', '비무' in page.locator('.hud-phase').inner_text())
        check('전투 레이어 유닛 생성', page.locator('.battle-layer .bt-unit').count() >= 3,
              str(page.locator('.battle-layer .bt-unit').count()))
        check('배속 버튼 존재', page.locator('[data-act="speed"]').count() >= 2)
        check('캔버스 크기', page.evaluate("() => {const c=document.querySelector('#fx-canvas'); return c.width>0 && c.height>0;}"))
        page.locator('[data-act="speed"][data-speed="2"]').click()
        page.wait_for_timeout(1800)
        page.screenshot(path=SHOTS + 'ui-05-battle.png')
        ov = overflow(page)
        check('전투 중 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))

        print('\n[7] 전투 종료 → 결과 화면')
        page.wait_for_selector('.overlay .result-panel', timeout=60000)
        page.wait_for_timeout(300)
        title = page.locator('.result-title').inner_text().strip()
        check('결과 표시', title in ('승리', '패배', '무승부'), title)
        page.screenshot(path=SHOTS + 'ui-06-result.png')
        ov = overflow(page)
        check('결과 오버레이 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        save_raw = page.evaluate("() => localStorage.getItem('murim-autobattler.save')")
        check('localStorage 기록 저장', save_raw is not None and 'bestRound' in (save_raw or ''), str(save_raw))
        page.locator('[data-act="continue"]').click()
        page.wait_for_timeout(400)
        check('다음 라운드 진입', page.locator('.hud-round b').inner_text().startswith('2'),
              page.locator('.hud-round b').inner_text())
        page.screenshot(path=SHOTS + 'ui-07-next-round.png')

        print('\n[8] 판매 · 리롤')
        gold_before = int(page.locator('#gold-value').inner_text())
        page.locator('[data-bench="2"]').click()
        page.wait_for_timeout(150)
        if page.locator('.bench-slot.bench-filled').count() > 0:
            page.locator('[data-act="sell"]').click()
            page.wait_for_timeout(200)
            check('판매로 골드 증가', int(page.locator('#gold-value').inner_text()) > gold_before,
                  page.locator('#gold-value').inner_text())
        gold_before = int(page.locator('#gold-value').inner_text())
        page.locator('[data-act="reroll"]').click()
        page.wait_for_timeout(200)
        check('리롤 -2골드', int(page.locator('#gold-value').inner_text()) == gold_before - 2,
              page.locator('#gold-value').inner_text())
        check('상점 4칸 갱신', page.locator('.shop-card:not(.shop-sold)').count() == 4,
              str(page.locator('.shop-card:not(.shop-sold)').count()))

        print('\n[9] 3라운드 클리어 → 비급서 3택1')
        page.goto(f'http://127.0.0.1:{port}/?round=3&seed=77', wait_until='networkidle')
        page.wait_for_timeout(400)
        page.screenshot(path=SHOTS + 'ui-08-round3.png')
        page.locator('[data-act="start"]').click()
        page.wait_for_timeout(300)
        page.locator('[data-act="speed"][data-speed="2"]').click()
        page.wait_for_selector('.overlay .result-panel', timeout=60000)
        title = page.locator('.result-title').inner_text().strip()
        page.screenshot(path=SHOTS + 'ui-09-r3-result.png')
        page.locator('[data-act="continue"]').click()
        page.wait_for_timeout(400)
        if title == '승리':
            check('비급서 모달 표시', page.locator('.scroll-panel').count() == 1)
            check('비급서 3장', page.locator('.scroll-card').count() == 3,
                  str(page.locator('.scroll-card').count()))
            page.screenshot(path=SHOTS + 'ui-10-scroll.png')
            ov = overflow(page)
            check('비급서 오버레이 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
            page.locator('.scroll-card').first.click()
            page.wait_for_timeout(400)
            check('비급서 선택 후 4라운드', page.locator('.hud-round b').inner_text().startswith('4'),
                  page.locator('.hud-round b').inner_text())
            check('비급서 칩 표시', page.locator('.f-scroll').count() == 1)
            check('비급서 선택 후 골드/상점 유지', page.locator('.shop-card').count() == 4)
            page.screenshot(path=SHOTS + 'ui-11-scroll-picked.png')
        else:
            print(f'  (3R 결과 {title} — 비급서는 승리 시에만 나옵니다)')

        print('\n[10] 보스전 · 진법/화경 표시')
        page.goto(f'http://127.0.0.1:{port}/?round=5&seed=5', wait_until='networkidle')
        page.wait_for_timeout(400)
        check('보스 진형 표시', page.locator('.board-enemy .is-boss').count() >= 1)
        check('화경 오라 표시', page.locator('.cell-filled.is-awaken').count() >= 1)
        check('진법 배지 표시', page.locator('.f-formation').count() >= 1,
              str(page.locator('.f-formation').count()))
        check('출전 상한 5', '5/5' in page.locator('.zone-ally .zone-meta').inner_text(),
              page.locator('.zone-ally .zone-meta').inner_text())
        page.screenshot(path=SHOTS + 'ui-12-boss-prep.png')
        check('보스 타일에 왕관', page.locator('.board-enemy .boss-crown').count() >= 1)
        page.locator('[data-act="start"]').click()
        page.wait_for_timeout(600)
        cut = {'seen': False, 'grand': False, 'hanja': ''}
        for _ in range(90):
            page.wait_for_timeout(60)
            if page.locator('.cutin.show').count():
                cut['seen'] = True
                text = page.locator('.cutin-hanja').inner_text().strip()
                if text and not cut['hanja']:
                    cut['hanja'] = text
                    page.screenshot(path=SHOTS + 'ui-19-cutin.png')
                if page.locator('.cutin.is-grand').count():
                    cut['grand'] = True
            if cut['grand']:
                break
        check('필살 무공 컷인 표시', cut['seen'], str(cut))
        check('컷인에 무공 한자', len(cut['hanja']) > 0, cut['hanja'])
        check('화경/보스 큰 컷인(is-grand)', cut['grand'], str(cut))
        page.wait_for_timeout(900)
        page.screenshot(path=SHOTS + 'ui-13-boss-battle.png')
        page.locator('[data-act="skip"]').click()
        page.wait_for_timeout(600)
        check('보스전 결과 화면', page.locator('.overlay').count() == 1)
        page.screenshot(path=SHOTS + 'ui-14-boss-result.png')

        print('\n[11] 상점 합체 배지 · 구매 즉시 화경')
        page.goto(f'http://127.0.0.1:{port}/?merge=1&seed=1', wait_until='networkidle')
        page.wait_for_timeout(400)
        check('합체 가능 카드 2장', page.locator('.shop-card.is-merge').count() == 2,
              str(page.locator('.shop-card.is-merge').count()))
        merge_card = page.locator('.shop-card.is-merge').first
        check('합체 가능! 배지', '합체 가능!' in merge_card.inner_text(), merge_card.inner_text())
        border = merge_card.evaluate("el => getComputedStyle(el).borderTopColor")
        check('카드 빨간 테두리', border == 'rgb(232, 68, 63)', border)
        glow = merge_card.evaluate("el => getComputedStyle(el).boxShadow")
        check('카드 빨간 글로우', '232, 68, 63' in glow, glow)
        normal_border = page.locator('[data-shop="2"]').evaluate("el => getComputedStyle(el).borderTopColor")
        check('일반 카드는 빨간색 아님', normal_border != 'rgb(232, 68, 63)', normal_border)
        check('보유 1 표시', page.locator('[data-shop="3"] .card-owned').inner_text().strip() == '보유 1',
              page.locator('[data-shop="3"] .card-owned').inner_text())
        check('미보유 카드는 표시 없음', page.locator('[data-shop="2"] .card-owned').count() == 0)
        ov = overflow(page)
        check('합체 배지 상태 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        page.screenshot(path=SHOTS + 'ui-15-merge-badge.png')

        page.locator('[data-shop="0"]').click()
        page.wait_for_timeout(350)
        check('구매 즉시 화경 오라', page.locator('.cell-filled.is-awaken').count() == 1,
              str(page.locator('.cell-filled.is-awaken').count()))
        check('화경 승급 토스트', page.locator('.toast.is-awaken').count() >= 1,
              str(page.locator('.toast.is-awaken').count()))
        check('구매 후 배지 사라짐', page.locator('.shop-card.is-merge').count() == 0)
        check('대기석 한 장 남음', page.locator('.bench-slot.bench-filled').count() == 1,
              str(page.locator('.bench-slot.bench-filled').count()))
        page.screenshot(path=SHOTS + 'ui-16-merge-bought.png')

        print('\n[12] 상점 잠금 · 이자 표시')
        page.goto(f'http://127.0.0.1:{port}/?seed=4242', wait_until='networkidle')
        page.wait_for_timeout(400)
        check('잠금 전 라벨', page.locator('[data-act="shop-lock"]').inner_text().strip() == '🔓 잠금',
              page.locator('[data-act="shop-lock"]').inner_text())
        page.locator('[data-act="shop-lock"]').click()
        page.wait_for_timeout(250)
        check('잠금 상태 라벨', page.locator('[data-act="shop-lock"]').inner_text().strip() == '🔒 잠금됨',
              page.locator('[data-act="shop-lock"]').inner_text())
        check('잠금 안내 문구', '다음 라운드 유지' in page.locator('.shop-head').inner_text(),
              page.locator('.shop-head').inner_text())
        check('잠금 토스트', page.locator('.toast').count() >= 1)
        page.screenshot(path=SHOTS + 'ui-23-shop-lock.png')

        gold = int(page.locator('#gold-value').inner_text())
        interest = page.locator('#interest-value').inner_text().strip()
        check('이자 표기 = 골드/10', interest == f'이자 +{min(5, gold // 10)}', f'{gold}골드 → {interest}')

        # 비무를 시작하려면 진형에 한 명은 있어야 한다.
        page.locator('[data-shop="0"]').click()
        page.wait_for_timeout(200)
        page.locator('[data-bench="0"]').click()
        page.wait_for_timeout(150)
        page.locator('.board-ally [data-cell="13"]').click()
        page.wait_for_timeout(200)
        check('잠금 상태에서도 구매·배치 가능', page.locator('.board-ally .cell-filled').count() == 1)
        shop_before = page.evaluate("() => document.querySelector('.shop-grid').innerText.replace(/\\n/g, ' ')")

        page.locator('[data-act="start"]').click()
        page.wait_for_timeout(400)
        page.locator('[data-act="speed"][data-speed="2"]').click()
        page.wait_for_selector('.overlay .result-panel', timeout=60000)
        page.locator('[data-act="continue"]').click()
        page.wait_for_timeout(500)
        shop_after = page.evaluate("() => document.querySelector('.shop-grid').innerText.replace(/\\n/g, ' ')")
        check('잠금 시 다음 라운드에도 상점 유지', shop_after == shop_before, f'{shop_before} → {shop_after}')
        check('잠금 자동 해제', page.locator('[data-act="shop-lock"]').inner_text().strip() == '🔓 잠금',
              page.locator('[data-act="shop-lock"]').inner_text())
        check('라운드 2 진입', page.locator('.hud-round b').inner_text().startswith('2'),
              page.locator('.hud-round b').inner_text())
        page.screenshot(path=SHOTS + 'ui-24-shop-locked-next.png')

        gold_before = int(page.locator('#gold-value').inner_text())
        page.locator('[data-act="reroll"]').click()
        page.wait_for_timeout(250)
        gold_after = int(page.locator('#gold-value').inner_text())
        check('리롤 후 이자 실시간 갱신',
              page.locator('#interest-value').inner_text().strip() == f'이자 +{min(5, gold_after // 10)}',
              f'{gold_before} → {gold_after} / {page.locator("#interest-value").inner_text()}')

        print('\n[13] 4라운드 클리어 → 무림 기연')
        page.goto(f'http://127.0.0.1:{port}/?round=4&seed=5', wait_until='networkidle')
        page.wait_for_timeout(400)
        check('4라운드 진입', page.locator('.hud-round b').inner_text().startswith('4'))
        page.locator('[data-act="start"]').click()
        page.wait_for_timeout(400)
        page.locator('[data-act="speed"][data-speed="2"]').click()
        page.wait_for_selector('.overlay .result-panel', timeout=60000)
        check('4라운드 비무 승리', page.locator('.result-title').inner_text().strip() == '승리',
              page.locator('.result-title').inner_text())
        page.locator('[data-act="continue"]').click()
        page.wait_for_timeout(500)
        check('기연 모달 표시', page.locator('.event-panel').count() == 1)
        check('기연 제목·한자', page.locator('.event-title').inner_text().strip() != ''
              and page.locator('.event-hanja').inner_text().strip() != '',
              page.locator('.event-title').inner_text())
        choices = page.locator('.event-choice')
        check('선택지 2~3개', 2 <= choices.count() <= 3, str(choices.count()))
        ov = overflow(page)
        check('기연 오버레이 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        page.screenshot(path=SHOTS + 'ui-25-event.png')

        gold_before = int(page.locator('#gold-value').inner_text())
        lives_before = int(page.locator('.hud-lives b').inner_text().replace('❤', '').strip())
        bench_before = page.locator('.bench-slot.bench-filled').count()
        first_hint = choices.first.inner_text()
        choices.first.click()
        page.wait_for_timeout(600)
        check('기연 선택 후 5라운드', page.locator('.hud-round b').inner_text().startswith('5'),
              page.locator('.hud-round b').inner_text())
        check('기연 결과 토스트', page.locator('.toast').count() >= 1,
              first_hint.replace('\n', ' | '))
        changed = {
            'gold': int(page.locator('#gold-value').inner_text()) != gold_before,
            'life': int(page.locator('.hud-lives b').inner_text().replace('❤', '').strip()) != lives_before,
            'bench': page.locator('.bench-slot.bench-filled').count() != bench_before,
            'boon': page.locator('.f-boon').count() > 0,
        }
        check('기연 결과가 상태에 반영', any(changed.values()), f'{changed} / {first_hint.replace(chr(10), " | ")}')
        page.screenshot(path=SHOTS + 'ui-26-event-picked.png')

        print('\n[14] 협객 등급표 모달 열기 · 닫기')
        page.goto(f'http://127.0.0.1:{port}/?merge=1&seed=1', wait_until='networkidle')
        page.wait_for_timeout(400)
        check('등급표 버튼 표시', page.locator('[data-act="codex"]').count() == 1)
        page.locator('[data-act="codex"]').click()
        page.wait_for_timeout(300)
        check('등급표 모달 열림', page.locator('.codex-panel').count() == 1)
        check('모달 제목', '협객 등급표' in page.locator('.codex-panel').inner_text(),
              page.locator('.codex-title').inner_text())
        check('승급 규칙 한 줄', '같은 협객 3명' in page.locator('.codex-rule').inner_text() and '화경' in page.locator('.codex-rule').inner_text(),
              page.locator('.codex-rule').inner_text())
        check('코스트 구역 3개', page.locator('.codex-section').count() == 3)
        check('유닛 12행', page.locator('.codex-row').count() == 12,
              str(page.locator('.codex-row').count()))
        check('등급표에 스프라이트', page.locator('.codex-row img.sp').count() == 12,
              str(page.locator('.codex-row img.sp').count()))
        check('코스트 라벨', '1코스트' in page.inner_text('.codex-scroll') and '3코스트' in page.inner_text('.codex-scroll'))
        row = page.locator('.codex-row[data-unit="hwasan_swordsman"]')
        row_text = row.inner_text()
        check('행에 이름·문파·병종·스탯·무공·화경',
              all(word in row_text for word in ('화산검객', '화산', '검객', 'HP 560', 'HP 1792', '화산검법', '이십사수매화검법')),
              row_text.replace('\n', ' | '))
        ov = overflow(page)
        check('등급표 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        page.screenshot(path=SHOTS + 'ui-17-codex.png')

        scroll = page.evaluate("() => {const s = document.querySelector('.codex-scroll'); return {sh: s.scrollHeight, ch: s.clientHeight};}")
        check('등급표 내부 스크롤', scroll['sh'] > scroll['ch'], str(scroll))
        page.mouse.wheel(0, 400)
        page.wait_for_timeout(250)
        shifted = page.evaluate("() => document.querySelector('.codex-scroll').scrollTop")
        check('등급표 스크롤 동작', shifted > 0, str(shifted))
        ov = overflow(page)
        check('스크롤 후에도 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))
        page.screenshot(path=SHOTS + 'ui-18-codex-scroll.png')

        page.locator('.codex-scroll').click(position={'x': 40, 'y': 20})
        page.wait_for_timeout(200)
        check('모달 안쪽 클릭은 닫히지 않음', page.locator('.codex-panel').count() == 1)
        page.locator('.codex-close').click()
        page.wait_for_timeout(250)
        check('닫기 버튼으로 닫힘', page.locator('.codex-panel').count() == 0)
        check('닫은 뒤 상점 유지', page.locator('.shop-card').count() == 4)
        page.locator('[data-act="codex"]').click()
        page.wait_for_timeout(250)
        page.mouse.click(5, 5)
        page.wait_for_timeout(250)
        check('배경 클릭으로 닫힘', page.locator('.codex-panel').count() == 0)
        ov = overflow(page)
        check('닫은 뒤 오버플로 없음', not ov['docOverflow'] and not ov['frameOverflow'], str(ov))

        ctx.close()
        browser.close()

    print('\n콘솔/페이지 에러:', logs if logs else '없음')
    if logs:
        failures.append('console errors')
    print('')
    if failures:
        print(f'✗ 실패 {len(failures)}건: {failures}')
        sys.exit(1)
    print('✓ 브라우저 검증 전부 통과')


main()
