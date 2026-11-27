import './style.css';
import { loadGameData } from './data';
import { createDemoState, createInitialState } from './engine/state';
import { renderApp } from './render/screen';

/**
 * 진입점.
 * - 기본: 1라운드 정비 화면
 * - `?demo=1`: 5라운드 중보스전 예시 진형 (레이아웃 확인용)
 */
const data = loadGameData();
const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('#app 루트 엘리먼트를 찾지 못했습니다.');
}

const isDemo = new URLSearchParams(window.location.search).get('demo') === '1';
const state = isDemo ? createDemoState(data) : createInitialState(data);

renderApp(root, state, data);
