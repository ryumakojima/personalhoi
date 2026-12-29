/* 実際のプレイヤー操作を見て進むチュートリアル。命令や時間を勝手に変更しない。 */
(function(root) {
  const lessons = [
    ['軍を選ぶ','画面下の司令官カードを押し、軍を選択します。','selarmy'],
    ['前線を割り当てる','「前線」を押し、地図上で光る州を選びます。','cmd|front'],
    ['攻勢の目標を決める','「攻勢の目標」を押し、光る敵の都市を選びます。','cmd|goal'],
    ['攻勢を実行する','「実行」を押すと、軍は自動で前線へ移動し、攻勢を始めます。','exec|1'],
    ['時間を進める','右上の再生ボタンを押してください。速さは隣の棒で変えられます。','play'],
    ['時間を止める','右上の停止ボタンを押します。いつでも時間を止めて考えられます。','play'],
    ['操作の基本を習得しました','地図を進めて戦闘が起きると「詳報」に記録されます。ヘルプからいつでも復習できます。','']
  ];
  const start = h => ({ step:0, army:'', h });
  function advance(t, c) {
    let n = {...t};
    if (n.step < 4 && n.army && (!c.army || c.army.id !== n.army)) { n.step = 0; n.army = ''; }
    if (n.step === 0 && c.army) { n.army = c.army.id; n.step++; }
    if (n.step === 1 && c.army?.front) n.step++;
    if (n.step === 2 && c.army?.goal) n.step++;
    if (n.step === 3 && c.army?.exec) { n.step++; n.h = c.h; }
    if (n.step === 4 && c.h > n.h) n.step++;
    if (n.step === 5 && !c.running) n.step++;
    return n;
  }
  const Tutorial = { lessons, start, advance };
  root.TUTORIAL = Tutorial;
  if (typeof module !== 'undefined') module.exports = Tutorial;
})(typeof window !== 'undefined' ? window : globalThis);
