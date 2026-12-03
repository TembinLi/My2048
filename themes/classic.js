/* 经典主题：使用引擎默认的数字规则，只补充成就与音效 */
So2048.registerTheme({
  id: 'classic',
  sounds: { merge: 'pop', win: 'win', over: 'down' },
  achievements: [
    { id: 'classic_first', icon: '✨', name: { zh: '第一次合并', en: 'First Merge' },  desc: { zh: '合并任意两个方块', en: 'Merge any two tiles' }, on: 'merge' },
    { id: 'classic_128',   icon: '🌱', name: { zh: '渐入佳境', en: 'Warming Up' },     desc: { zh: '合成 128', en: 'Make 128' },   on: { make: 128 } },
    { id: 'classic_512',   icon: '🔥', name: { zh: '火力全开', en: 'On Fire' },        desc: { zh: '合成 512', en: 'Make 512' },   on: { make: 512 } },
    { id: 'classic_2048',  icon: '👑', name: { zh: '2048！', en: '2048!' },            desc: { zh: '合成 2048', en: 'Make 2048' }, on: { make: 2048 } },
    { id: 'classic_4096',  icon: '🚀', name: { zh: '超越极限', en: 'Beyond' },          desc: { zh: '合成 4096', en: 'Make 4096' }, on: { make: 4096 } },
  ],
});
