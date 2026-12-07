/* ==========================================================
   日本語の改行を「ことばの切れ目」でだけ起こす
   ・スマホのせまい画面だと、ふつうは1文字ずつどこでも折り返すので
     「ストーリ／ー」「さがし／にいく」のような変な位置で切れる
   ・文を文節っぽいかたまりに分け、切れ目に <wbr> を入れて、
     かたまりの中では折り返さない（CSS の word-break: keep-all）
   ・.jp-wrap の中の文字に、あとから入った文字もふくめて自動でかける
   ========================================================== */
const HIRA = /[ぁ-ゟ]/;
const SMALL_OR_LONG = /[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮーー〜～]/;
const CLOSE = /[、。，．！？!?…‥」』）)】〉》・〜～]/;
const OPEN = /[「『（(【〈《]/;
/** ひらがなが続くときに、ここで切ってよい助詞（後ろで切る） */
const PARTICLE = /[はがをにでもへの]/;
/** 文字列を、改行してよい位置で分ける */
export function splitPhrases(text) {
    const out = [];
    let cur = '';
    let hiraRun = 0;
    const chars = [...text];
    for (let i = 0; i < chars.length; i++) {
        const ch = chars[i] ?? '';
        const next = chars[i + 1] ?? '';
        cur += ch;
        hiraRun = HIRA.test(ch) ? hiraRun + 1 : 0;
        if (!next)
            break;
        let cut = false;
        if (/\s/.test(ch))
            cut = true;
        else if (CLOSE.test(ch) && !CLOSE.test(next))
            cut = true;
        // ひらがな（助詞など）のあとに漢字・カタカナ・英数字が来たら、そこが文節の切れ目
        else if (HIRA.test(ch) && !HIRA.test(next) && !SMALL_OR_LONG.test(next) && !CLOSE.test(next))
            cut = true;
        // ひらがなばかりが長く続くときは、助詞のあとで切る
        else if (HIRA.test(ch) && HIRA.test(next) && hiraRun >= 3 && PARTICLE.test(ch) && !SMALL_OR_LONG.test(next) &&
            // 後ろが2文字以上つづくときだけ（「ね。」だけが次の行に行かないように）
            HIRA.test(chars[i + 2] ?? ''))
            cut = true;
        if (OPEN.test(next))
            cut = true;
        if (cut) {
            out.push(cur);
            cur = '';
            hiraRun = 0;
        }
    }
    if (cur)
        out.push(cur);
    return out;
}
/** 自分で作った文字ノード（もう一度処理しない） */
const done = new WeakSet();
function wrapTextNode(node) {
    if (done.has(node))
        return;
    const text = node.data;
    if (text.length < 6 || !/[぀-ヿ一-鿿]/.test(text)) {
        done.add(node);
        return;
    }
    const parts = splitPhrases(text);
    if (parts.length <= 1) {
        done.add(node);
        return;
    }
    const frag = document.createDocumentFragment();
    parts.forEach((part, i) => {
        if (i > 0)
            frag.appendChild(document.createElement('wbr'));
        const t = document.createTextNode(part);
        done.add(t);
        frag.appendChild(t);
    });
    node.replaceWith(frag);
}
function wrapIn(root) {
    if (root.nodeType === Node.TEXT_NODE) {
        const parent = root.parentElement;
        if (parent?.closest('.jp-wrap'))
            wrapTextNode(root);
        return;
    }
    if (!(root instanceof Element))
        return;
    const scopes = root.closest('.jp-wrap') ? [root] : [...root.querySelectorAll('.jp-wrap')];
    for (const scope of scopes) {
        const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
        const nodes = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode())
            nodes.push(n);
        nodes.forEach(wrapTextNode);
    }
}
/** 起動時に1回呼ぶ。いまある文字と、あとから入る文字の両方にかける */
/** 文章が出るところ（パネル・会話・ふきだし・お知らせ・チュートリアル・マップ） */
const SCOPES = '.panel, .talk-box, .skill-hint, #toasts, .tutorial-card, .story-screen, .title-card, .stage-hud';
export function initJpWrap() {
    document.querySelectorAll(SCOPES).forEach((el) => el.classList.add('jp-wrap'));
    wrapIn(document.body);
    const mo = new MutationObserver((records) => {
        for (const r of records) {
            if (r.type === 'characterData') {
                const t = r.target;
                done.delete(t);
                wrapIn(t);
            }
            else {
                r.addedNodes.forEach((n) => wrapIn(n));
            }
        }
    });
    // 見張るのは文章が出るところだけ（スコアなど毎フレーム変わる文字は見ない）
    document.querySelectorAll('.jp-wrap').forEach((el) => mo.observe(el, { childList: true, subtree: true, characterData: true }));
}
//# sourceMappingURL=jpwrap.js.map