// =============================================================
// ROUGH FISHING ― 起動
// =============================================================
import './styles/style.css';
import { boot, getBattle, startBattle, mapScreen, dexScreen, dexDetail, menuScreen, Settings } from './ui/screens.js';
import { G, resetGame, saveGame } from './core/state.js';
import { Field } from './field/field.js';
import { Sound } from './audio/audio.js';
import { PX } from './render/pixel.js';
import * as content from './data/content.js';
import { initSaves } from './core/save.ts';
import * as saveApi from './core/save.ts';

// セーブを読み込んでから起動する
initSaves().catch(() => {}).then(() => boot());

// 動作確認・テスト用の窓口（ブラウザのコンソールから RF.G などで中身を見られる）
declare global { interface Window { RF: unknown } }
window.RF = {
  G, resetGame, saveGame, Field, Sound, PX, Settings, content, saveApi,
  get battle() { return getBattle(); },
  startBattle, mapScreen, dexScreen, dexDetail, menuScreen,
};
