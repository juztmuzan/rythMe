// Lyrics in Latin letters ("Huruf Latin"), offline. Every stretch of a line is read by the rules of its own script, so
// a sign or an English word in between changes nothing. Kanji and hanzi share one script: the lyrics tell which it is.
import { romajiJa } from './romaji.mjs';
import { sungReading } from './japanese.mjs';
import { readKorean, readThai, readIndic, readArabic, readOther } from './scripts.mjs';

const JA = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}々〆ー]';
const STRETCH = new RegExp(`(?<east>(?:\\d+(?=${JA}))?${JA}+(?:\\d+${JA}+)*)|(?<ko>[가-힣]+)|(?<th>[\\u0e00-\\u0e7f]+)|(?<hi>[\\u0900-\\u0d7f]+)|(?<ar>\\p{Script=Arabic}[\\p{Script=Arabic}\\p{M}]*)|(?<latin>[\\p{Script=Latin}\\d][\\p{Script=Latin}\\p{M}\\d'’]*)|(?<other>\\p{L}[\\p{L}\\p{M}]*)`, 'gu');
const han = /\p{Script=Han}/u, kana = /[\u3041-\u30fa]/, onlyNo = l => !/[\u3041-\u306d\u306f-\u30fa]/.test(l);

// Characters Japanese has in print; 们, 这 or 說 are not among them.
let printed;
function japanesePrint(line) {
  if (!printed) {
    const bytes = [];
    for (let a = 0x88; a <= 0xea; a++) if (a < 0xa0 || a > 0xdf) for (let b = 0x40; b <= 0xfc; b++) if (b !== 0x7f) bytes.push(a, b);
    printed = new Set(new TextDecoder('shift_jis').decode(new Uint8Array(bytes)));
  }
  return [...line].every(c => !han.test(c) || c === '々' || printed.has(c));
}

// Traditional characters as the pinyin dictionary knows them: it only tells 還有 (hái) from 還錢 (huán) in simplified ones.
const PAIRS = '愛爱這这個个們们來来時时會会說说過过還还為为對对開开關关讓让從从進进無无見见聽听風风雲云與与後后夢梦長长樂乐覺觉處处當当數数應应種种傳传彈弹轉转調调興兴間间難难給给裡里裏里麼么著着沒没樣样誰谁話话淚泪離离點点遠远邊边歲岁憶忆記记頭头臉脸淺浅輕轻銀银華华寫写詩诗詞词聲声歡欢戀恋傷伤遺遗憾憾燈灯陽阳陰阴飛飞鳥鸟魚鱼馬马車车門门問问閃闪滅灭熱热涼凉濕湿靜静亂乱變变總总終终結结緣缘線线續续紅红綠绿藍蓝黃黄顏颜麗丽優优雙双隨随隱隐陪陪現现場场錯错請请謝谢誓誓許许認认識识讀读課课誤误論论護护計计訴诉試试該该詳详語语響响頁页順顺須须願愿顧顾題题領领類类驚惊驗验騙骗體体鬧闹鐘钟鎖锁鏡镜鐵铁錢钱鮮鲜龍龙歸归歷历曆历懷怀憐怜懶懒戲戏戰战戶户擁拥擔担據据揮挥搖摇損损換换撲扑攜携敵敌斷断於于晝昼曉晓暫暂東东極极構构標标機机橋桥檢检權权歐欧殘残殺杀氣气漢汉湧涌溫温滿满漸渐潔洁淨净渾浑滄沧煙烟煩烦爭争牽牵狀状獨独獻献瘋疯發发盡尽眾众礙碍禮礼穩稳窮穷窗窗筆笔節节簡简糾纠純纯紙纸級级細细紳绅組组絕绝統统絲丝緊紧綿绵緒绪編编練练緩缓縱纵織织繞绕繼继義义習习聖圣聯联職职肅肃膽胆與与舊旧艷艳藝艺藥药蘭兰虛虚號号蟲虫衛卫補补裝装複复親亲觀观觸触貓猫負负財财貴贵買买賣卖賞赏賴赖趕赶跡迹踐践躍跃軟软載载輪轮輸输辦办農农連连運运達达遲迟選选遙遥鄉乡醜丑醫医釋释閉闭陣阵陸陆際际雜杂雖虽雞鸡霧雾靈灵韻韵飄飘飯饭飲饮餘余駕驾鬆松麥麦黨党齊齐兩两並并亞亚亙亘僅仅傾倾價价億亿儘尽內内冊册凍冻劃划則则剛刚創创劇剧勁劲動动勝胜勞劳勢势勵励區区協协單单卻却參参吳吴員员哪哪唸念問问啟启喚唤喪丧嗎吗嗚呜嘆叹嘗尝囑嘱圍围園园圓圆圖图團团執执報报塵尘墜坠壓压壞坏壯壮夠够夾夹奪夺奮奋婦妇媽妈嬌娇孫孙學学實实寧宁寶宝將将尋寻導导屆届層层島岛嶼屿帶带幫帮幹干幾几庫库廳厅張张強强彎弯徑径徹彻恆恒悶闷惡恶惱恼愴怆慘惨慣惯慮虑懸悬拋抛掛挂掙挣掃扫採采撐撑擊击擋挡擇择擾扰攔拦攝摄';
let plain, pinyin;
async function readChinese(text) {
  pinyin ??= (await import('pinyin-pro')).pinyin;
  if (!plain) { plain = new Map(); for (let i = 0, c = [...PAIRS]; i < c.length; i += 2) plain.set(c[i], c[i + 1]); }
  return pinyin([...text].map(c => plain.get(c) ?? c).join(''), { toneType: 'symbol', nonZh: 'consecutive' }).replace(/\s{2,}/g, ' ').trim();
}

/** Each line as it is said, in Latin letters. Lines that already are in Latin letters come back as they were. */
export async function romanize(lines) {
  const all = lines.map(l => String(l ?? '').normalize('NFKC').replace(/ํา/g, 'ำ'));
  // Lines without kana are Japanese in a Japanese song, and Chinese in a Chinese one that borrows a Japanese line.
  const inKana = all.filter(l => kana.test(l) && !onlyNo(l)).length, bare = all.filter(l => han.test(l) && !kana.test(l));
  const mostlyJapanese = inKana > bare.filter(l => !japanesePrint(l)).length && inKana > bare.length * .3;
  const isJapanese = l => (kana.test(l) && !onlyNo(l)) || (mostlyJapanese && japanesePrint(l));
  const ukrainian = all.some(l => /[іїєґ]/i.test(l));

  const cut = all.map(l => {
    const ja = isJapanese(l), text = ja ? sungReading(l) : l, parts = [];
    let at = 0;
    for (const m of text.matchAll(STRETCH)) {
      if (m.index > at) parts.push({ kind: 'sign', text: text.slice(at, m.index) });
      const kind = Object.keys(m.groups).find(k => m.groups[k] !== undefined);
      parts.push({ kind: kind === 'east' ? (ja || kana.test(m[0]) ? 'ja' : 'zh') : kind, text: m[0] });
      at = m.index + m[0].length;
    }
    if (at < text.length) parts.push({ kind: 'sign', text: text.slice(at) });
    return parts;
  });
  const japanese = cut.flat().filter(p => p.kind === 'ja');
  if (japanese.length) { const read = await romajiJa(japanese.map(p => p.text)); japanese.forEach((p, i) => { p.text = read[i]; }); }
  for (const p of cut.flat()) {
    if (p.kind === 'zh') p.text = await readChinese(p.text);
    else if (p.kind === 'ko') p.text = readKorean(p.text);
    else if (p.kind === 'th') p.text = readThai(p.text);
    else if (p.kind === 'hi') p.text = readIndic(p.text);
    else if (p.kind === 'ar') p.text = readArabic(p.text);
    else if (p.kind === 'other') p.text = readOther(p.text, ukrainian);
  }
  return cut.map(parts => {
    if (parts.every(p => p.kind === 'latin' || p.kind === 'sign')) return parts.map(p => p.text).join('').trim();
    let out = '';
    parts.forEach((p, i) => {
      const before = parts[i - 1];
      if (p.kind === 'sign') out += p.text.replace(/[、,](?!\d)/g, ', ').replace(/[。．]/g, '. ').replace(/[「『《〈【]/g, ' “').replace(/[」』》〉】]/g, '” ').replace(/[・·]/g, ' ').replace(/([!?])(?=$)/, '$1 ').replace(/\(/g, ' (').replace(/\)/g, ') ').replace(/[~〜]/g, ' ~ ');
      else out += (before && before.kind !== 'sign' ? ' ' : '') + p.text;
    });
    return out.replace(/\s+/g, ' ').replace(/ ([,.!?”)])/g, '$1').replace(/([“(]) /g, '$1').trim();
  });
}
