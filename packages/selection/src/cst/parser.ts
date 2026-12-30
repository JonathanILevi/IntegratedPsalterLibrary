import {
  cloneCstNode,
  createBoundNode,
  createBoundToken,
  createBoundVersion,
  createPartRangeNode,
  createPsalmNode,
  createPsalmRangeNode,
  createSelectionNode,
  createTuneNode,
  createVerseNode,
  createVerseRangeNode,
  createVersionNode,
  cstRanges,
  cstTunes,
  type CstNode,
} from './cst.js';
import { tokenize } from './lexer.js';
import { createSpan, type Token } from './token.js';

type ParseMode = 'Psalm' | 'Verse' | 'Part' | 'Tune';

function peekNonWhitespace(
  tokens: readonly Token[],
  startIdx: number,
): readonly [number, Token] | null {
  for (let idx = startIdx; idx < tokens.length; idx++) {
    const tok = tokens[idx]!;
    if (tok.kind.kind !== 'whitespace') {
      return [idx, tok];
    }
  }
  return null;
}

function attachTokenToActiveTune(
  cst: CstNode,
  tuneIdx: number | null,
  token: Token,
): void {
  if (tuneIdx !== null) {
    const el = cst.children[tuneIdx];
    if (el && el.kind === 'node' && el.node.kind.kind === 'tune') {
      el.node.children.push({ kind: 'token', token });
      return;
    }
  }
  cst.children.push({ kind: 'token', token });
}

function appendTuneWord(
  cst: CstNode,
  tuneIdxRef: { current: number | null },
  tokens: readonly Token[],
  i: number,
  token: Token,
): void {
  if (tuneIdxRef.current === null) {
    const tune = createTuneNode('', token.span);
    cst.children.push({ kind: 'node', node: tune });
    tuneIdxRef.current = cst.children.length - 1;
  }
  const valStr = token.text;
  const el = cst.children[tuneIdxRef.current];
  if (el && el.kind === 'node' && el.node.kind.kind === 'tune') {
    const childIdx = el.node.children.length;
    if (el.node.kind.value.value.length === 0) {
      el.node.kind.value = createBoundToken(valStr, childIdx);
    } else {
      const prevIsWs = i > 0 && tokens[i - 1]!.kind.kind === 'whitespace';
      const sep = prevIsWs ? ' ' : '';
      el.node.kind.value = createBoundToken(
        `${el.node.kind.value.value}${sep}${valStr}`,
        el.node.kind.value.childIdx,
      );
    }
  }
  attachTokenToActiveTune(cst, tuneIdxRef.current, token);
}

function attachTokenToPsalm(
  cst: CstNode,
  psalmIdx: number | null,
  token: Token,
): void {
  if (psalmIdx !== null) {
    const el = cst.children[psalmIdx];
    if (
      el &&
      el.kind === 'node' &&
      (el.node.kind.kind === 'psalm' || el.node.kind.kind === 'psalmRange')
    ) {
      el.node.children.push({ kind: 'token', token });
      return;
    }
  }
  cst.children.push({ kind: 'token', token });
}

function attachTokenToActive(
  cst: CstNode,
  psalmIdx: number | null,
  rangeIdx: number | null,
  mode: ParseMode,
  tuneIdx: number | null,
  token: Token,
): void {
  if (mode === 'Tune') {
    attachTokenToActiveTune(cst, tuneIdx, token);
    return;
  }

  if (psalmIdx !== null && rangeIdx !== null) {
    const pEl = cst.children[psalmIdx];
    if (pEl && pEl.kind === 'node') {
      const rEl = pEl.node.children[rangeIdx];
      if (
        rEl &&
        rEl.kind === 'node' &&
        (rEl.node.kind.kind === 'verseRange' || rEl.node.kind.kind === 'partRange')
      ) {
        rEl.node.children.push({ kind: 'token', token });
        return;
      }
    }
  }

  if (psalmIdx !== null) {
    const pEl = cst.children[psalmIdx];
    if (
      pEl &&
      pEl.kind === 'node' &&
      (pEl.node.kind.kind === 'psalm' || pEl.node.kind.kind === 'psalmRange')
    ) {
      pEl.node.children.push({ kind: 'token', token });
      return;
    }
  }

  cst.children.push({ kind: 'token', token });
}

/**
 * Parses an input selection string into a lossless Concrete Syntax Tree ({@link CstNode}).
 * Every character, whitespace delimiter, and punctuation mark is preserved verbatim.
 */
export function parseCst(input: string): CstNode {
  const tokens = tokenize(input);
  const cst = createSelectionNode(createSpan(0, input.length));

  if (tokens.length === 0) {
    return cst;
  }

  let currentMode: ParseMode = 'Psalm';
  let currentPsalmIdx: number | null = null;
  let currentRangeIdx: number | null = null;
  const tuneIdxRef: { current: number | null } = { current: null };

  let i = 0;

  while (i < tokens.length) {
    const token = tokens[i]!;

    switch (token.kind.kind) {
      case 'whitespace':
        attachTokenToActive(
          cst,
          currentPsalmIdx,
          currentRangeIdx,
          currentMode,
          tuneIdxRef.current,
          token,
        );
        i += 1;
        break;

      case 'keyword':
        switch (token.kind.keyword) {
          case 'Psalm': {
            currentMode = 'Psalm';
            currentRangeIdx = null;
            tuneIdxRef.current = null;
            const pNode = createPsalmNode('', token.span);
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
            attachTokenToPsalm(cst, currentPsalmIdx, token);
            i += 1;
            break;
          }
          case 'Part':
            currentMode = 'Part';
            currentRangeIdx = null;
            tuneIdxRef.current = null;
            attachTokenToActive(cst, currentPsalmIdx, null, currentMode, tuneIdxRef.current, token);
            i += 1;
            break;
          case 'Tune': {
            currentMode = 'Tune';
            currentRangeIdx = null;
            currentPsalmIdx = null;
            const tune = createTuneNode('', token.span);
            cst.children.push({ kind: 'node', node: tune });
            tuneIdxRef.current = cst.children.length - 1;
            attachTokenToActiveTune(cst, tuneIdxRef.current, token);
            i += 1;
            break;
          }
          case 'Verse':
            currentMode = 'Verse';
            currentRangeIdx = null;
            attachTokenToActive(cst, currentPsalmIdx, null, currentMode, tuneIdxRef.current, token);
            i += 1;
            break;
          case 'Version':
            attachTokenToActive(
              cst,
              currentPsalmIdx,
              currentRangeIdx,
              currentMode,
              tuneIdxRef.current,
              token,
            );
            i += 1;
            break;
        }
        break;

      case 'version':
        if (currentMode === 'Tune') {
          appendTuneWord(cst, tuneIdxRef, tokens, i, token);
        } else {
          const vNode = createVersionNode(token.kind.spec, token.span);
          vNode.children.push({ kind: 'token', token });
          if (currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node') {
              const childIdx = pEl.node.children.length;
              pEl.node.children.push({ kind: 'node', node: vNode });
              if (pEl.node.kind.kind === 'psalm') {
                pEl.node.kind.version = createBoundVersion(token.kind.spec, {
                  kind: 'separate',
                  childIdx,
                });
              }
            } else {
              cst.children.push({ kind: 'node', node: vNode });
            }
          } else {
            cst.children.push({ kind: 'node', node: vNode });
          }
          currentRangeIdx = null;
        }
        i += 1;
        break;

      case 'punctuation': {
        const text = token.text;
        if (text === ';') {
          currentMode = 'Tune';
          currentRangeIdx = null;
          currentPsalmIdx = null;
          tuneIdxRef.current = null;
          cst.children.push({ kind: 'token', token });
          i += 1;
        } else if (text === ':') {
          if (currentMode === 'Tune') {
            attachTokenToActiveTune(cst, tuneIdxRef.current, token);
            i += 1;
            continue;
          }
          if (currentMode === 'Part') {
            attachTokenToActive(
              cst,
              currentPsalmIdx,
              currentRangeIdx,
              currentMode,
              tuneIdxRef.current,
              token,
            );
            i += 1;
            continue;
          }
          if (i > 0 && tokens[i - 1]!.kind.kind === 'keyword') {
            attachTokenToActive(
              cst,
              currentPsalmIdx,
              currentRangeIdx,
              currentMode,
              tuneIdxRef.current,
              token,
            );
            i += 1;
            continue;
          }
          currentMode = 'Verse';
          tuneIdxRef.current = null;
          if (currentPsalmIdx === null) {
            const pNode = createPsalmNode('', token.span);
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
          }
          attachTokenToPsalm(cst, currentPsalmIdx, token);
          i += 1;
        } else if (text === '#') {
          if (currentMode === 'Tune') {
            if (tuneIdxRef.current === null) {
              const tune = createTuneNode('', token.span);
              cst.children.push({ kind: 'node', node: tune });
              tuneIdxRef.current = cst.children.length - 1;
            }
            attachTokenToActiveTune(cst, tuneIdxRef.current, token);
            i += 1;
            if (i < tokens.length) {
              const nextTok = tokens[i]!;
              if (nextTok.kind.kind === 'number') {
                const numStr = `${nextTok.kind.num}${nextTok.kind.suffix ?? ''}`;
                const el = cst.children[tuneIdxRef.current];
                if (el && el.kind === 'node' && el.node.kind.kind === 'tune') {
                  const childIdx = el.node.children.length;
                  el.node.kind.tuneNumber = createBoundToken(numStr, childIdx);
                }
                attachTokenToActiveTune(cst, tuneIdxRef.current, nextTok);
                i += 1;
              }
            }
          } else {
            attachTokenToActive(
              cst,
              currentPsalmIdx,
              currentRangeIdx,
              currentMode,
              tuneIdxRef.current,
              token,
            );
            i += 1;
          }
        } else if (text === ',') {
          currentRangeIdx = null;
          let isInterPsalmComma = false;
          if (currentMode !== 'Tune' && currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node') {
              const nextNw = peekNonWhitespace(tokens, i + 1);
              const afterNw = nextNw ? peekNonWhitespace(tokens, nextNw[0] + 1) : null;
              const nextIsPsalmKw =
                nextNw !== null &&
                ((nextNw[1].kind.kind === 'keyword' && nextNw[1].kind.keyword === 'Psalm') ||
                  (nextNw[1].kind.kind === 'word' &&
                    /^(?:ps|psa|psalm|psalms)$/i.test(nextNw[1].text)));
              const nextHasColon = afterNw !== null && afterNw[1].text === ':';
              const isEmptyRanges =
                pEl.node.kind.kind === 'psalm' && cstRanges(pEl.node).length === 0;
              isInterPsalmComma =
                pEl.node.kind.kind === 'psalmRange' ||
                isEmptyRanges ||
                nextIsPsalmKw ||
                nextHasColon;
            }
          }
          if (isInterPsalmComma) {
            currentMode = 'Psalm';
            currentPsalmIdx = null;
            cst.children.push({ kind: 'token', token });
            i += 1;
            continue;
          }
          attachTokenToActive(cst, currentPsalmIdx, null, currentMode, tuneIdxRef.current, token);
          i += 1;
        } else if (text === '-' || text.toLowerCase() === 'to') {
          if (currentMode === 'Tune') {
            appendTuneWord(cst, tuneIdxRef, tokens, i, token);
            i += 1;
            continue;
          }
          const nextNw = peekNonWhitespace(tokens, i + 1);
          const afterNw = nextNw ? peekNonWhitespace(tokens, nextNw[0] + 1) : null;

          const nextIsNum = nextNw !== null && nextNw[1].kind.kind === 'number';
          const afterIsColon = afterNw !== null && afterNw[1].text === ':';

          let isPsalmRangeEscalation = false;
          if (currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            const isPsalmNode = pEl?.kind === 'node' && pEl.node.kind.kind === 'psalm';
            if (currentMode === 'Psalm') {
              isPsalmRangeEscalation = isPsalmNode && nextIsNum;
            } else if (currentMode === 'Verse') {
              isPsalmRangeEscalation = isPsalmNode && nextIsNum && afterIsColon;
            }
          }

          if (isPsalmRangeEscalation && currentPsalmIdx !== null && nextNw !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node') {
              const oldP = cloneCstNode(pEl.node);
              const [nextTokIdx, nextTok] = nextNw;
              const toPsalmVal =
                nextTok.kind.kind === 'number'
                  ? `${nextTok.kind.num}${nextTok.kind.suffix ?? ''}`
                  : nextTok.text;

              const oldPsalmBt =
                oldP.kind.kind === 'psalm'
                  ? oldP.kind.psalm
                  : createBoundToken('', 0);

              const prNode = createPsalmRangeNode(
                oldPsalmBt.value,
                toPsalmVal,
                createSpan(oldP.span.start, nextTok.span.end),
              );
              if (prNode.kind.kind === 'psalmRange') {
                prNode.kind.fromPsalm.childIdx = oldPsalmBt.childIdx;
              }

              for (let childIdx = 0; childIdx < oldP.children.length; childIdx++) {
                const child = oldP.children[childIdx]!;
                if (
                  currentMode === 'Verse' &&
                  childIdx === currentRangeIdx &&
                  child.kind === 'node' &&
                  child.node.kind.kind === 'verseRange'
                ) {
                  const vr = child.node;
                  const fromBt = vr.kind.kind === 'verseRange' ? vr.kind.from : null;
                  for (let k = 0; k < vr.children.length; k++) {
                    const vrChild = vr.children[k]!;
                    if (fromBt && k === fromBt.childIdx && vrChild.kind === 'token') {
                      const vNode = createVerseNode(fromBt.value, vrChild.token.span);
                      vNode.children.push(vrChild);
                      const verseNodeIdx = prNode.children.length;
                      prNode.children.push({ kind: 'node', node: vNode });
                      if (prNode.kind.kind === 'psalmRange') {
                        prNode.kind.fromVerse = createBoundNode(fromBt.value, verseNodeIdx);
                      }
                    } else {
                      prNode.children.push(vrChild);
                    }
                  }
                } else {
                  prNode.children.push(child);
                }
              }

              while (i < nextTokIdx) {
                prNode.children.push({ kind: 'token', token: tokens[i]! });
                i += 1;
              }
              const toPsalmIdx = prNode.children.length;
              prNode.children.push({ kind: 'token', token: nextTok });
              if (prNode.kind.kind === 'psalmRange') {
                prNode.kind.toPsalm.childIdx = toPsalmIdx;
              }
              i = nextTokIdx + 1;

              if (afterNw !== null && afterNw[1].text === ':') {
                const [colonIdx] = afterNw;
                while (i <= colonIdx) {
                  prNode.children.push({ kind: 'token', token: tokens[i]! });
                  i += 1;
                }
                while (i < tokens.length && tokens[i]!.kind.kind === 'whitespace') {
                  prNode.children.push({ kind: 'token', token: tokens[i]! });
                  i += 1;
                }
                if (i < tokens.length) {
                  const tvTok = tokens[i]!;
                  if (
                    tvTok.kind.kind === 'number' ||
                    tvTok.kind.kind === 'namedVerse' ||
                    tvTok.kind.kind === 'word'
                  ) {
                    const vNode = createVerseNode(tvTok.text, tvTok.span);
                    vNode.children.push({ kind: 'token', token: tvTok });
                    const toVerseIdx = prNode.children.length;
                    prNode.children.push({ kind: 'node', node: vNode });
                    if (prNode.kind.kind === 'psalmRange') {
                      prNode.kind.toVerse = createBoundNode(tvTok.text, toVerseIdx);
                    }
                    prNode.span = createSpan(prNode.span.start, tvTok.span.end);
                    i += 1;
                  }
                }
              }

              cst.children[currentPsalmIdx] = { kind: 'node', node: prNode };
              currentRangeIdx = null;
              currentMode = 'Psalm';
              continue;
            }
          }

          // Otherwise regular range inside current psalm
          if (currentRangeIdx === null && currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            const isEmptyPsalm =
              pEl?.kind === 'node' &&
              pEl.node.kind.kind === 'psalm' &&
              pEl.node.kind.psalm.value.length === 0;
            if (pEl && pEl.kind === 'node' && (currentMode !== 'Psalm' || isEmptyPsalm)) {
              const rNode =
                currentMode === 'Part'
                  ? createPartRangeNode('', null, token.span)
                  : createVerseRangeNode('', null, token.span);
              pEl.node.children.push({ kind: 'node', node: rNode });
              currentRangeIdx = pEl.node.children.length - 1;
            }
          }

          if (currentPsalmIdx !== null && currentRangeIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node') {
              const rEl = pEl.node.children[currentRangeIdx];
              if (rEl && rEl.kind === 'node') {
                if (rEl.node.kind.kind === 'verseRange') {
                  rEl.node.children.push({ kind: 'token', token });
                  i += 1;
                  if (i < tokens.length && tokens[i]!.kind.kind === 'whitespace') {
                    rEl.node.children.push({ kind: 'token', token: tokens[i]! });
                    i += 1;
                  }
                  const nextTok = tokens[i];
                  if (
                    nextTok &&
                    (nextTok.kind.kind === 'number' || nextTok.kind.kind === 'namedVerse')
                  ) {
                    const toIdx = rEl.node.children.length;
                    rEl.node.children.push({ kind: 'token', token: nextTok });
                    rEl.node.kind.to = createBoundToken(nextTok.text, toIdx);
                    i += 1;
                  } else {
                    rEl.node.kind.to = createBoundToken('', rEl.node.children.length);
                  }
                  continue;
                }
                if (rEl.node.kind.kind === 'partRange') {
                  rEl.node.children.push({ kind: 'token', token });
                  i += 1;
                  if (i < tokens.length && tokens[i]!.kind.kind === 'whitespace') {
                    rEl.node.children.push({ kind: 'token', token: tokens[i]! });
                    i += 1;
                  }
                  const nextTok = tokens[i];
                  if (
                    nextTok &&
                    (nextTok.kind.kind === 'number' ||
                      nextTok.kind.kind === 'part' ||
                      nextTok.kind.kind === 'word')
                  ) {
                    const toIdx = rEl.node.children.length;
                    rEl.node.children.push({ kind: 'token', token: nextTok });
                    rEl.node.kind.partTo = createBoundToken(nextTok.text, toIdx);
                    i += 1;
                  } else {
                    rEl.node.kind.partTo = createBoundToken('', rEl.node.children.length);
                  }
                  continue;
                }
              }
            }
          }

          attachTokenToActive(
            cst,
            currentPsalmIdx,
            currentRangeIdx,
            currentMode,
            tuneIdxRef.current,
            token,
          );
          i += 1;
        } else {
          if (currentMode === 'Tune') {
            appendTuneWord(cst, tuneIdxRef, tokens, i, token);
            i += 1;
            continue;
          }
          if (text === '(') {
            const nextTok = peekNonWhitespace(tokens, i + 1);
            if (nextTok && nextTok[1].kind.kind === 'version') {
              currentRangeIdx = null;
            }
          }
          attachTokenToActive(
            cst,
            currentPsalmIdx,
            currentRangeIdx,
            currentMode,
            tuneIdxRef.current,
            token,
          );
          i += 1;
        }
        break;
      }

      case 'number':
      case 'namedVerse':
      case 'part':
      case 'word':
      case 'error': {
        const tokenText = token.text;

        if (token.kind.kind === 'word') {
          const low = tokenText.toLowerCase();
          if (low === 'p' || low === 'pt' || low === 'part' || low === 'parts') {
            currentMode = 'Part';
            currentRangeIdx = null;
            tuneIdxRef.current = null;
            attachTokenToActive(cst, currentPsalmIdx, null, currentMode, tuneIdxRef.current, token);
            i += 1;
            continue;
          }
          if (low === 'ps' || low === 'psa' || low === 'psalm' || low === 'psalms') {
            currentMode = 'Psalm';
            currentRangeIdx = null;
            tuneIdxRef.current = null;
            const pNode = createPsalmNode('', token.span);
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
            attachTokenToPsalm(cst, currentPsalmIdx, token);
            i += 1;
            continue;
          }
          if (currentMode !== 'Tune') {
            currentMode = 'Tune';
            currentRangeIdx = null;
            currentPsalmIdx = null;
            tuneIdxRef.current = null;
          }
        } else if (token.kind.kind === 'namedVerse' && currentMode === 'Psalm') {
          currentMode = 'Tune';
          currentRangeIdx = null;
          currentPsalmIdx = null;
          tuneIdxRef.current = null;
        } else if (token.kind.kind === 'part') {
          currentMode = 'Part';
          currentRangeIdx = null;
          if (currentPsalmIdx === null) {
            const pNode = createPsalmNode('', token.span);
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
          }
          const pEl = cst.children[currentPsalmIdx];
          if (pEl && pEl.kind === 'node') {
            const pr = createPartRangeNode(String(token.kind.part), null, token.span);
            pr.children.push({ kind: 'token', token });
            pEl.node.children.push({ kind: 'node', node: pr });
            currentRangeIdx = pEl.node.children.length - 1;
          }
          i += 1;
          continue;
        }

        let isNewPsalm = currentMode === 'Psalm';
        if (!isNewPsalm && currentMode === 'Verse' && currentPsalmIdx !== null) {
          let prevIdx = i - 1;
          while (prevIdx >= 0 && tokens[prevIdx]!.kind.kind === 'whitespace') {
            prevIdx -= 1;
          }
          const prevTok = prevIdx >= 0 ? tokens[prevIdx] : undefined;
          const isAfterComma = prevTok?.text === ',';
          const isAfterPsalmKw =
            prevTok?.kind.kind === 'keyword' && prevTok.kind.keyword === 'Psalm';
          let isAfterColonFollowingPsalmKw = false;
          if (prevTok?.text === ':') {
            let beforeColon = prevIdx - 1;
            while (beforeColon >= 0 && tokens[beforeColon]!.kind.kind === 'whitespace') {
              beforeColon -= 1;
            }
            const bcTok = beforeColon >= 0 ? tokens[beforeColon] : undefined;
            isAfterColonFollowingPsalmKw =
              bcTok?.kind.kind === 'keyword' && bcTok.kind.keyword === 'Psalm';
          }

          if (isAfterComma || isAfterPsalmKw) {
            const nextNw = peekNonWhitespace(tokens, i + 1);
            if (nextNw && nextNw[1].text === ':') {
              isNewPsalm = true;
            } else {
              const pEl = cst.children[currentPsalmIdx];
              if (pEl && pEl.kind === 'node' && cstRanges(pEl.node).length === 0) {
                isNewPsalm = true;
              }
            }
          } else if (isAfterColonFollowingPsalmKw) {
            const pEl = cst.children[currentPsalmIdx];
            if (
              pEl &&
              pEl.kind === 'node' &&
              pEl.node.kind.kind === 'psalm' &&
              pEl.node.kind.psalm.value.length === 0 &&
              cstRanges(pEl.node).length === 0
            ) {
              const hasSuffix = token.kind.kind === 'number' && token.kind.suffix !== null;
              const nextNw = peekNonWhitespace(tokens, i + 1);
              const hasFollowingNumbers =
                nextNw !== null && nextNw[1].kind.kind === 'number';
              const afterNextNw =
                nextNw !== null &&
                (nextNw[1].text === '-' || nextNw[1].text.toLowerCase() === 'to')
                  ? peekNonWhitespace(tokens, nextNw[0] + 1)
                  : null;
              const isDashRange =
                afterNextNw !== null && afterNextNw[1].kind.kind === 'number';
              if (hasSuffix || hasFollowingNumbers || isDashRange) {
                isNewPsalm = true;
              }
            }
          }
        }

        if (isNewPsalm) {
          currentMode = 'Psalm';
          const valStr =
            token.kind.kind === 'number'
              ? `${token.kind.num}${token.kind.suffix ?? ''}`
              : tokenText;

          let needNew = true;
          if (currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node' && pEl.node.kind.kind === 'psalm') {
              needNew = pEl.node.kind.psalm.value.length > 0;
            }
          }

          const versionBound =
            token.kind.kind === 'number' &&
            (token.kind.suffix === 'a' || token.kind.suffix === 'b')
              ? createBoundVersion(
                  { kind: 'number', value: token.kind.suffix === 'a' ? 1 : 2 },
                  { kind: 'suffix' },
                )
              : null;

          if (needNew) {
            const pNode = createPsalmNode(valStr, token.span);
            const childIdx = pNode.children.length;
            pNode.children.push({ kind: 'token', token });
            if (pNode.kind.kind === 'psalm') {
              pNode.kind.psalm.childIdx = childIdx;
              pNode.kind.version = versionBound;
            }
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
          } else if (currentPsalmIdx !== null) {
            const pEl = cst.children[currentPsalmIdx];
            if (pEl && pEl.kind === 'node' && pEl.node.kind.kind === 'psalm') {
              const childIdx = pEl.node.children.length;
              pEl.node.children.push({ kind: 'token', token });
              pEl.node.kind.psalm = createBoundToken(valStr, childIdx);
              pEl.node.kind.version = versionBound;
            }
          }

          const nextNw = peekNonWhitespace(tokens, i + 1);
          if (
            nextNw &&
            nextNw[1].text !== '-' &&
            nextNw[1].text !== ':' &&
            nextNw[1].text.toLowerCase() !== 'to'
          ) {
            currentMode = 'Verse';
          }
          i += 1;
          continue;
        }

        if (currentMode === 'Verse' || currentMode === 'Part') {
          if (currentPsalmIdx === null) {
            const pNode = createPsalmNode('', token.span);
            cst.children.push({ kind: 'node', node: pNode });
            currentPsalmIdx = cst.children.length - 1;
          }
          const pEl = cst.children[currentPsalmIdx];
          if (pEl && pEl.kind === 'node') {
            if (currentMode === 'Part') {
              const pr = createPartRangeNode(tokenText, null, token.span);
              pr.children.push({ kind: 'token', token });
              pEl.node.children.push({ kind: 'node', node: pr });
              currentRangeIdx = pEl.node.children.length - 1;
            } else {
              const vr = createVerseRangeNode(tokenText, null, token.span);
              vr.children.push({ kind: 'token', token });
              pEl.node.children.push({ kind: 'node', node: vr });
              currentRangeIdx = pEl.node.children.length - 1;
            }
          }
          i += 1;
          continue;
        }

        if (currentMode === 'Tune') {
          appendTuneWord(cst, tuneIdxRef, tokens, i, token);
          i += 1;
          continue;
        }

        attachTokenToActive(
          cst,
          currentPsalmIdx,
          currentRangeIdx,
          currentMode,
          tuneIdxRef.current,
          token,
        );
        i += 1;
        break;
      }
    }
  }

  if (currentMode === 'Tune' && tuneIdxRef.current === null && cstTunes(cst).length === 0) {
    const lastToken = tokens[tokens.length - 1];
    const endOffset = lastToken ? lastToken.span.end : 0;
    const tune = createTuneNode('', createSpan(endOffset, endOffset));
    cst.children.push({ kind: 'node', node: tune });
  }

  return cst;
}
