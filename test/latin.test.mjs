// Lyrics in Latin letters: every phrase here is made up for the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { romanize } from '../lib/latin.mjs';

const reads = async pairs => assert.deepEqual(await romanize(Object.keys(pairs)), Object.values(pairs));

test('a sign or an English word does not change how the rest of the line is read', () => reads({
  '夜を越えて…': 'yoru o koete...', '「さよなら」と言った': '“sayonara” to itta', '待って！行かないで': 'matte! ikanaide', 'Baby 君だけを': 'Baby kimi dake o', 'Don’t stop': 'Don’t stop', '날 봐 君だけ': 'nal bwa kimi dake',
}));
test('Japanese endings stay on their word, particles stand alone', () => reads({
  会いたくて: 'aitakute', 好きだった: 'suki datta', 忘れられない人: 'wasurerarenai hito', 泣いてたんだ: 'naitetanda', 歌いましょう: 'utaimashō', 君じゃなくて: 'kimi ja nakute', 消えてしまいそうで: 'kiete shimaisō de', わかんないよ: 'wakannai yo', 花は咲く: 'hana wa saku', ギュッと: 'gyutto', あっ: 'a',
}));
test('Japanese words are read the way they are sung', () => reads({
  一人じゃない: 'hitori ja nai', '2人の夜': 'futari no yoru', '3年前の夏': '3 nen mae no natsu', 傍にいて: 'soba ni ite', 手を叩け: 'te o tatake', 水面に映る月: 'minamo ni utsuru tsuki', 本当は怖い: 'hontō wa kowai', 言い訳: 'iiwake', 昏い過去: 'kurai kako', 黄昏の街: 'tasogare no machi', '宇宙（そら）を見上げて': 'sora o miagete', 恋愛: "ren'ai", 踊ろう: 'odorō',
}));
test('Korean is written as it is pronounced', () => reads({
  사랑해요: 'saranghaeyo', 좋아해: 'joahae', '같이 가자': 'gachi gaja', 없어: 'eopseo', 괜찮아: 'gwaenchana', 합니다: 'hamnida', 설날: 'seollal', 독립: 'dongnip', 좋고: 'joko', '못 잊어': 'mot ijeo', '자기야 Oh my': 'jagiya Oh my',
}));
test('Chinese has its tones, also from traditional characters', () => reads({
  我爱你: 'wǒ ài nǐ', 還有你: 'hái yǒu nǐ', 長大了: 'zhǎng dà le', 快樂的音樂: 'kuài lè de yīn yuè', '我们的爱，不会变': 'wǒ men de ài, bú huì biàn',
}));
test('kanji or hanzi: the lyrics as a whole tell', async () => {
  assert.deepEqual(await romanize(['君に会いたい', '会いに行くよ', '未来']), ['kimi ni aitai', 'ai ni iku yo', 'mirai']);
  assert.deepEqual(await romanize(['我爱你', '月亮代表我的心', '愛を込めて']), ['wǒ ài nǐ', 'yuè liàng dài biǎo wǒ de xīn', 'ai o komete']);
});
test('Thai, the scripts of India, Cyrillic, Greek and Arabic', async () => {
  await reads({ ฉันรักเธอ: 'chan rak thoe', สวัสดี: 'sawatdi', หัวใจ: 'huachai', คิดถึงเธอ: 'khitthueng thoe', เพลง: 'phleng', สวย: 'suai', น้ำตา: 'namta' });
  await reads({ 'तुम मेरे हो': 'tum mere ho', धड़कन: 'dharkan', मतलब: 'matlab', 'உயிரே என் காதல்': 'uyire en kathal' });
  await reads({ 'любовь моя, объясни': 'lyubov moya, obyasni', ουρανός: 'uranos', 'أنا أحبك': 'ana ahbk' });
  await reads({ 'моє кохання': 'moie kokhannya', гарний: 'harnyi' });
});
test('what has nothing to read stays as it is', () => reads({ '': '', '♪': '♪', '(Yeah)': '(Yeah)', 'Hello, my love': 'Hello, my love' }));
