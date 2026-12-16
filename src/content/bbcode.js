// Minimal BBCode -> HTML for live preview (phpBB-ish)
(function(global){
  const SMILES_URL_BASE = "https://image.warforum.xyz/images/smiles/";
  const SMILES = [
    [":grin:","icon_biggrin.gif"],[":smile:","icon_smile.gif"],[":sad:","icon_sad.gif"],
    [":-P","icon_030.gif"],[":shock:","icon_eek.gif"],[":???:","icon_confused.gif"],
    [":cool:","icon_cool.gif"],[":lol:","icon_lol.gif"],["::)):","icon_08.gif"],
    [":)","icon_020.gif"],[":razz:","icon_razz.gif"],[":oops:","icon_redface.gif"],
    [":cry:","icon_cry.gif"],[":evil:","icon_evil.gif"],[":twisted:","icon_twisted.gif"],
    [":roll:","icon_rolleyes.gif"],[";-)","icon_wink.gif"],[":!:","icon_exclaim.gif"],
    [":?:","icon_question.gif"],[":idea:","icon_idea.gif"],[":arrow:","icon_arrow.gif"],
    [":mrgreen:","icon_mrgreen.gif"],["::-{:","icon_01.gif"],[":pig:","icon_038.gif"],
    [":nee:","nee.gif"],[":D","icon_029.gif"],[":-D","icon_034.gif"],[":-)","icon_041.gif"],
    [":(","icon_032.gif"],[":new:","new.gif"],[":cz:","czflag.gif"],[":sk:","skflag.gif"],
  ];
  function escapeHtml(s){
    return s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  }
  function bb2html(input){
    let s = escapeHtml(input);
    // URLs
    s = s.replace(/\[url\](https?:\/\/[^\s\[]+)\[\/url\]/gi, '<a href="$1" target="_blank" rel="noreferrer">$1</a>');
    s = s.replace(/\[url=(https?:\/\/[^\s\]]+)\]([\s\S]*?)\[\/url\]/gi, '<a href="$1" target="_blank" rel="noreferrer">$2</a>');
    // IMG
    s = s.replace(/\[img\](https?:\/\/[^\s\[]+)\[\/img\]/gi, '<img src="$1" alt="">');
    // Basic formatting
    s = s.replace(/\[b\]([\s\S]*?)\[\/b\]/gi, "<strong>$1</strong>");
    s = s.replace(/\[i\]([\s\S]*?)\[\/i\]/gi, "<em>$1</em>");
    s = s.replace(/\[u\]([\s\S]*?)\[\/u\]/gi, "<u>$1</u>");
    s = s.replace(/\[code\]([\s\S]*?)\[\/code\]/gi, "<pre><code>$1</code></pre>");
    s = s.replace(/\[quote(?:=\"([^\"]+)\")?\]([\s\S]*?)\[\/quote\]/gi, (_m,a,b)=>{
      const who = a ? `<div class="dbb-qwho">${escapeHtml(a)}</div>` : "";
      return `<blockquote class="dbb-quote">${who}${b}</blockquote>`;
    });
    // Lists
    s = s.replace(/\[list\]([\s\S]*?)\[\/list\]/gi, (_m,body)=>{
      const items = body.split(/\[\*\]/).map(x=>x.trim()).filter(Boolean);
      return "<ul>" + items.map(i=>`<li>${i}</li>`).join("") + "</ul>";
    });
    // line breaks
    s = s.replace(/\r?\n/g, "<br>");
    // smiles
    for (const [code, file] of SMILES) {
      const esc = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(esc, "g"), `<img class="dbb-smile" src="${SMILES_URL_BASE}${file}" alt="${code}">`);
    }
    return s;
  }

  // Validate paired BBCode tags with a stack, respecting CODE/NOPARSE/PRE.
  // analyzeTags() also returns exact source ranges for live editor highlighting.
  // Unknown custom tags are ignored to avoid false positives on forum-specific BBCode.
  function analyzeTags(input){
    const text = String(input ?? "");
    const supported = new Set([
      "b","i","u","s","strike","del","ins",
      "quote","code","noparse","pre",
      "list","img","url","email","hide","spoiler",
      "color","size","font","align","center","left","right",
      "sub","sup","youtube","video","audio","flash","media",
      "table","thead","tbody","tr","td","th","attachment","br","hr"
    ]);
    const voidTags = new Set(["*","br","hr"]);
    const protectedTags = new Set(["code","noparse","pre"]);
    // Complete tags first. Then recognize only plausible damaged tags, without
    // modifying the original text or losing its precise source coordinates.
    const tokenRe = /\[(\/)?(\*|[a-z][a-z0-9_-]*)(?:[ \t]*=[ \t]*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\[\]\r\n]*))?\s*\]|\[(\/?)(img|url)(?=https?:\/\/)|\[(\/?)([a-z][a-z0-9_-]*)(?![a-z0-9_-])|\/([a-z][a-z0-9_-]*)\]|(?<!\S)([a-z][a-z0-9_-]*)\]/gi;
    const tokens = Array.from(text.matchAll(tokenRe), match => {
      const complete = Boolean(match[2]);
      const name = (match[2] || match[4] || match[6] || match[7] || match[8]).toLowerCase();
      return {
        name,
        closing: Boolean(match[1] || match[3] || match[5] || match[7]),
        index: match.index,
        length: match[0].length,
        damaged: complete ? null : (match[7] || match[8] ? "left" : "right")
      };
    }).filter(token => supported.has(token.name));
    const stack = [];
    const errors = [];
    const ranges = [];
    let protectedTag = null;

    function lineAt(index){
      let line = 1;
      for (let i = 0; i < index; i++) {
        if (text.charCodeAt(i) === 10) line++;
      }
      return line;
    }
    function addError(index, length, message){
      errors.push(`Řádek ${lineAt(index)}: ${message}`);
      ranges.push({start:index, end:index + Math.max(1, length), message});
    }

    function hasCloserAhead(i, name, protectedContent = false, includeDamaged = false, beforeParent = null){
      for (let j = i + 1; j < tokens.length; j++){
        const next = tokens[j];
        if (beforeParent && beforeParent !== name && next.name === beforeParent && next.closing && !next.damaged) return false;
        if (next.name !== name) continue;
        if (next.closing && (!next.damaged || includeDamaged)) return true;
        if (!protectedContent && !next.closing && !next.damaged) return false;
      }
      return false;
    }
    function bracketError(token){
      const kind = token.closing ? "Uzavírací" : "Otevírací";
      const expected = token.closing ? `[/${token.name}]` : `[${token.name}]`;
      const bracket = token.damaged === "left" ? "[" : "]";
      addError(token.index, token.length, `${kind} tag ${expected}: chybí závorka ${bracket}.`);
    }
    function terminalTag(token){
      // A repeated opening tag at the end of a logical line (or immediately
      // before another closing tag) is a plausible omitted slash.
      const lineEnd = text.indexOf("\n", token.index + token.length);
      const tail = text.slice(token.index + token.length, lineEnd < 0 ? text.length : lineEnd).trim();
      return !tail || tail.startsWith("[/");
    }

    for (let i = 0; i < tokens.length; i++){
      const token = tokens[i];
      const {closing, name, index, length, damaged} = token;
      const matchingIndex = stack.map(entry => entry.name).lastIndexOf(name);

      // Protected content stays literal. Recover a damaged closing delimiter
      // only when there is no real closing delimiter later.
      if (protectedTag){
        if (name !== protectedTag) continue;
        if (closing && !damaged){
          if (matchingIndex >= 0) stack.splice(matchingIndex, 1);
          protectedTag = null;
        } else if (closing && damaged && !hasCloserAhead(i, name, true)){
          bracketError(token);
          if (matchingIndex >= 0) stack.splice(matchingIndex, 1);
          protectedTag = null;
        } else if (!closing && !damaged && terminalTag(token) &&
                   matchingIndex >= 0 && text.slice(stack[matchingIndex].index + stack[matchingIndex].length, index).trim() &&
                   !hasCloserAhead(i, name, true, true)){
          addError(index, length, `Pravděpodobně chybí lomítko v uzavíracím tagu [/${name}].`);
          stack.splice(matchingIndex, 1);
          protectedTag = null;
        }
        continue;
      }

      if (damaged){
        if (closing){
          // A closing fragment without its opening bracket can occur in an
          // ordinary URL. Only infer it if the matching opener needs a closer.
          const realCloserAhead = matchingIndex >= 0 && hasCloserAhead(i, name);
          if (damaged === "left" && (matchingIndex < 0 || realCloserAhead)) continue;
          bracketError(token);
          if (matchingIndex >= 0 && !realCloserAhead) stack.splice(matchingIndex, 1);
        } else {
          // A fragment such as "b]" or "[b" is ambiguous prose unless
          // a corresponding closing tag follows it.
          if (matchingIndex >= 0 || !hasCloserAhead(i, name, false, true)) continue;
          bracketError(token);
          if (!voidTags.has(name)){
            stack.push({name, index, length, bracketReported:true});
            if (protectedTags.has(name)) protectedTag = name;
          }
        }
        continue;
      }

      if (voidTags.has(name)) {
        if (closing) addError(index, length, `Tag [/${name}] se nepoužívá jako párový tag.`);
        continue;
      }

      if (!closing){
        const previous = stack[stack.length - 1];
        // Recover a clear omitted slash before processing an enclosing tag.
        // Look ahead through valid nested openers: do not reinterpret a tag
        // when there are closing tags which could pair the nested markup.
        if (previous?.name === name && !previous.bracketReported &&
            terminalTag(token) && text.slice(previous.index + previous.length, index).trim() &&
            !hasCloserAhead(i, name, true, true, stack[stack.length - 2]?.name)){
          addError(index, length, `Pravděpodobně chybí lomítko v uzavíracím tagu [/${name}].`);
          stack.pop();
          continue;
        }
        stack.push({name, index, length});
        if (protectedTags.has(name)) protectedTag = name;
        continue;
      }

      const top = stack.length - 1;
      if (top >= 0 && stack[top].name === name){
        stack.pop();
        continue;
      }

      if (matchingIndex < 0){
        addError(index, length, `Uzavírací tag [/${name}] nemá odpovídající otevírací tag.`);
      } else {
        const stillOpen = stack[stack.length - 1];
        addError(
          index,
          length,
          `Nesprávné pořadí tagů: [/${name}] uzavírá [${name}], ale před ním zůstává otevřený [${stillOpen.name}].`
        );
        // Highlight the still-open opener too; it identifies the other side
        // of the invalid nesting. It may still be closed correctly later.
        ranges.push({
          start: stillOpen.index,
          end: stillOpen.index + stillOpen.length,
          message: `Otevřený tag [${stillOpen.name}] je v tomto místě nesprávně vnořený.`
        });
        // Remove only the matching opener; leave inner tags on the stack so
        // their own closing tags can still be checked without cascading errors.
        stack.splice(matchingIndex, 1);
      }
    }

    // A missing slash turns the intended closer into another opener. Only
    // infer this from *unmatched* adjacent same-name openers with real content
    // between them, and a plausible closing position. Valid nested BBCode
    // has already been paired and is not affected.
    for (let i = 0; i < stack.length; i++){
      const entry = stack[i];
      const next = stack[i + 1];
      if (next && next.name === entry.name && !entry.bracketReported &&
          !next.bracketReported && terminalTag(next) &&
          text.slice(entry.index + entry.length, next.index).trim()){
        addError(next.index, next.length, `Pravděpodobně chybí lomítko v uzavíracím tagu [/${next.name}].`);
        i++;
        continue;
      }
      if (!entry.bracketReported){
        addError(entry.index, entry.length, `Otevírací tag [${entry.name}] nemá odpovídající uzavírací tag.`);
      }
    }

    // Merge overlapping ranges so rendering never nests spans accidentally.
    ranges.sort((a,b) => a.start - b.start || a.end - b.end);
    const normalized = [];
    for (const range of ranges){
      const previous = normalized[normalized.length - 1];
      if (previous && range.start < previous.end){
        previous.end = Math.max(previous.end, range.end);
        if (range.message && !previous.message.includes(range.message)) {
          previous.message += " " + range.message;
        }
      } else {
        normalized.push({...range});
      }
    }

    return {errors, ranges:normalized};
  }

  function checkTags(input){
    return analyzeTags(input).errors;
  }

  global.DrobbekBB = { bb2html, checkTags, analyzeTags, SMILES, SMILES_URL_BASE };
})(globalThis);
