(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AttributeManaDecks = factory();
})(globalThis, function() {
  'use strict';
  const neutral = {銀級兵: 3, 金級兵: 2, 槍兵: 3, 前線兵: 3};
  const v82Defaults = {};
  function preset(id, name, retained, removed, added) {
    const counts = {...neutral, ...retained};
    v82Defaults[id] = {...counts, 歩兵: 4, ...removed};
    return Object.freeze({name, counts: Object.freeze({...counts, ...added})});
  }
  const presets = Object.freeze({
    red: preset('red', '赤単色',
      {戦列兵: 3, 盗賊: 3, ファイヤーボルト: 3, サラマンダー: 3, バーサーク: 2, 狂信者: 2},
      {ゴブリン: 4, 崩れゆく巨像: 2, 歴戦の傭兵: 3},
      {ディアブロ: 2, 精鋭兵: 2, 憤怒の悪鬼: 3, グラディエーター: 3, 遊撃騎兵: 3}),
    blue: preset('blue', '青単色',
      {ホープ: 3, チャリオット: 3, マナ: 3, 竜巻: 3, ヒーラー: 2, ソーサラー: 3, 踊り子: 2, 隠密: 2},
      {ポーン: 4},
      {求道者: 4, 占い師: 2, 戦術指揮官: 2}),
    mixed: preset('mixed', '赤青混合',
      {盗賊: 3, 戦列兵: 2, ファイヤーボルト: 3, ホープ: 2, 踊り子: 2, 竜巻: 2, マナ: 2},
      {ポーン: 3, ゴブリン: 3, 歴戦の傭兵: 3},
      {求道者: 4, 覇王の参謀: 3, ヒーラー: 3, 狂信者: 3})
  });

  function isV82Default(id, counts) {
    const previous = v82Defaults[id];
    return Object.entries(previous).every(([card, count]) => counts[card] === count)
      && Object.entries(counts).every(([card, count]) => count === (previous[card] ?? 0));
  }

  return {presets, isV82Default};
});
