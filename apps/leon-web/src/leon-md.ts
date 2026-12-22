// leon-md.ts — render idea text-block markdown fragments (the wire form
// idea uses inside `text` blocks) to HTML for DISPLAY: <callout> wrappers,
// <highlight color> tags, `#` headings, `-`/`1.` lists, `>` quotes,
// bold/italic/code/links, sub/sup ($$_2$$ / $$^2$$ — CMP-66). The contentEditable editor commits through the inverse serializeEdited() below; rendered blocks survive their own edit.
// this is matching how the idea app renders its own docs. Pure function,
// no React — unit-tested in tests/leon-md.test.ts.
//
// XSS note (for BlockView's dangerouslySetInnerHTML): every text run passes
// through esc(); the only unescaped passthroughs are the highlight colour
// class ([^a-z0-9-] filtered) and link hrefs from the wire, which is idea's
// own trusted markdown — no user HTML is ever emitted raw.

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const hlClass = (c: string): string => "hl-" + c.replace(/[^a-z0-9-]/gi, "").toLowerCase();

/** Inline markdown + idea <highlight> tags -> HTML (escaping handled here). */
export function inlineMarkdown(raw: string): string {
  const hls: [string, string][] = [];
  let s = raw.replace(
    /<highlight color="([^"]+)">([\s\S]*?)<\/highlight>/g,
    (_m, c: string, inner: string) => {
      hls.push([c, inlineMarkdown(inner)]);
      return "\u0000" + (hls.length - 1) + "\u0000";
    },
  );
  s = esc(s)
    .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => `<a class="wikilink" data-wikilink="${t}">${t}</a>`)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    // CMP-66 — Craft's inline-equation shortcuts: $$_2$$ → <sub>, $$^2$$ → <sup>.
    // Content is already esc()'d above, so wire text can never leak raw HTML here.
    .replace(/\$\$_([^$\s]+)\$\$/g, "<sub>$1</sub>")
    .replace(/\$\$\^([^$\s]+)\$\$/g, "<sup>$1</sup>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => {
    const [c, inner] = hls[Number(i)]!;
    return `<span class="hl ${hlClass(c)}">${inner}</span>`;
  });
}

/** A markdown fragment (one text block's `markdown`) -> block-level HTML.
 *  Consecutive list/quote lines group; <callout> wrappers (single- or
 *  multi-line) recurse into a .callout card; anything else becomes
 *  paragraphs/headings with inlineMarkdown applied. */
export function renderLeonFragment(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) { out.push("<p>" + inlineMarkdown(para.join("\n")) + "</p>"); para = []; }
  };
  const flushQuote = () => {
    if (quote.length) {
      out.push("<blockquote>" + quote.map((q) => "<p>" + inlineMarkdown(q) + "</p>").join("") + "</blockquote>");
      quote = [];
    }
  };
  const flushList = () => {
    if (!list) return;
    const tag = list.ordered ? "ol" : "ul";
    out.push(`<${tag}>` + list.items.map((i) => "<li>" + inlineMarkdown(i) + "</li>").join("") + `</${tag}>`);
    list = null;
  };
  const flushAll = () => { flushPara(); flushQuote(); flushList(); };

  for (let i = 0; i < lines.length; i++) {
    const t = (lines[i] ?? "").trimStart();

    // <callout> wrapper — collect through </callout> (may span lines), then
    // recurse so inner headings/quotes/lists/highlights render too.
    if (/^<callout>/.test(t)) {
      let buf = t.replace(/^<callout>\s?/, "");
      let j = i;
      while (!buf.includes("</callout>") && j + 1 < lines.length) {
        j++;
        buf += "\n" + (lines[j] ?? "").trimStart();
      }
      buf = buf.replace(/\s*<\/callout>\s*$/, "");
      flushAll();
      out.push('<div class="callout">' + renderLeonFragment(buf) + "</div>");
      i = j;
      continue;
    }

    if (t === "") { flushAll(); continue; }

    if (/^>\s?/.test(t)) {
      flushPara(); flushList();
      quote.push(t.replace(/^>\s?/, ""));
      continue;
    }
    flushQuote();

    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara(); flushList();
      const lvl = h[1]!.length;
      out.push(`<h${lvl}>` + inlineMarkdown(h[2]!) + `</h${lvl}>`);
      continue;
    }

    const ul = t.match(/^[-*]\s+(.*)$/);
    if (ul) {
      flushPara();
      if (list?.ordered) flushList();
      if (!list) list = { ordered: false, items: [] };
      list.items.push(ul[1]!);
      continue;
    }

    const ol = t.match(/^\d+[.)]\s+(.*)$/);
    if (ol) {
      flushPara();
      if (list && !list.ordered) flushList();
      if (!list) list = { ordered: true, items: [] };
      list.items.push(ol[1]!);
      continue;
    }

    flushList();
    para.push(t);
  }
  flushAll();
  return out.join("\n");
}

/** Serialize a contentEditable editor back to markdown (the inverse of
 *  inlineMarkdown): idea keeps the block formatted while editing, so the
 *  editor shows rendered marks and commits markdown on blur. SUB/SUP map
 *  back to Craft's $$ shortcuts, so a rendered block survives its own edit
 *  (CMP-66 round-trip). */
export function serializeEdited(el: Element): string {
  const walk = (node: Element): string => {
    let out = "";
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) { out += n.nodeValue ?? ""; return; }
      if (n.nodeType !== 1) return;
      const e = n as Element;
      const inner = walk(e);
      switch (e.tagName) {
        case "STRONG": case "B": out += `**${inner}**`; break;
        case "EM": case "I": out += `*${inner}*`; break;
        case "CODE": out += "`" + inner + "`"; break;
        case "A": out += `[${inner}](${e.getAttribute("href") ?? ""})`; break;
        case "SUB": out += `$$_${inner}$$`; break;
        case "SUP": out += `$$^${inner}$$`; break;
        case "BR": out += "\n"; break;
        case "DIV": case "P": out += (out.endsWith("\n") || out === "" ? "" : "\n") + inner + "\n"; break;
        default: out += inner;
      }
    });
    return out;
  };
  return walk(el).replace(/\n+$/, "");
}