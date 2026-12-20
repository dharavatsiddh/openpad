import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import DOMPurify from 'dompurify';
import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && publicKey ? createClient(url, publicKey) : null;
const cleanCode = (s) => s.trim().replace(/\s+/g, '-').slice(0, 48);
const starterHtml = '<h1>Untitled document</h1><p>Start writing together…</p>';
const freshDoc = () => ({ html: '', files: [] });
const fontChoices = [
  { name: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { name: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  { name: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
  { name: 'Courier New', stack: '"Courier New", Courier, monospace' },
  { name: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { name: 'Trebuchet MS', stack: '"Trebuchet MS", Arial, sans-serif' },
];
const defaultFormats = () => ({ bold: false, italic: false, underline: false, strike: false, font: 'Arial', size: '3', align: 'left', list: '' });
const countWords = (html) => {
  const template = document.createElement('template');
  template.innerHTML = html || '';
  template.content.querySelectorAll('.inline-file-card').forEach((card) => card.replaceWith(' '));
  template.content.querySelectorAll('br').forEach((line) => line.replaceWith(' '));
  template.content.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote').forEach((block) => { block.prepend(' '); block.append(' '); });
  return (template.content.textContent.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
};
const toolbarIcons = {
  bullets: <><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></>,
  numbers: <><path d="M9 6h11M9 12h11M9 18h11M3 4h2v4M3 11c3-2 4 1 0 3h3M3 17h2l-1 1c2 0 2 2-1 2"/></>,
  left: <path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>,
  center: <path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>,
  right: <path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>,
  clear: <><path d="M4 5h13M10 5l-3 13M13 15l6 6M19 15l-6 6"/></>,
};
function ToolbarButton({ label, active, onClick, children }) {
  return <button type="button" className={active ? 'is-active' : ''} title={label} aria-label={label} aria-pressed={active} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>{children}</button>;
}
function ToolbarIcon({ name }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{toolbarIcons[name]}</svg>;
}
const makeFileCard = (file) => {
  const card = document.createElement('div');
  card.className = 'inline-file-card'; card.dataset.path = file.path || '';
  card.contentEditable = 'false';
  const preview = document.createElement('span'); preview.className = 'inline-file-preview';
  let kind = 'File';
  if (file.type?.startsWith('image/')) {
    kind = 'Image'; const image = document.createElement('img'); image.src = file.url; image.alt = file.name; preview.appendChild(image);
  } else if (file.type?.startsWith('video/')) {
    kind = 'Video'; const video = document.createElement('video'); video.src = file.url; video.muted = true; video.preload = 'metadata'; preview.appendChild(video);
  } else {
    kind = file.type?.startsWith('audio/') ? 'Audio' : (file.name.split('.').pop()?.toUpperCase() || 'FILE');
    const icon = document.createElement('span'); icon.className = 'inline-file-icon'; icon.textContent = kind === 'Audio' ? '♫' : kind === 'PDF' ? 'PDF' : '↗'; preview.appendChild(icon);
  }
  const info = document.createElement('span'); info.className = 'inline-file-info';
  const name = document.createElement('span'); name.className = 'inline-file-name'; name.textContent = file.name;
  const caption = document.createElement('span'); caption.className = 'inline-file-caption'; caption.textContent = `${kind} · Click to open`;
  info.append(name, caption);
  const open = document.createElement('span'); open.className = 'inline-file-open'; open.textContent = '↗';
  const link = document.createElement('a'); link.className = 'inline-file-link'; link.href = file.url; link.target = '_blank'; link.rel = 'noreferrer'; link.setAttribute('aria-label', `Open ${file.name}`);
  link.append(preview, info, open);
  const remove = document.createElement('button'); remove.className = 'inline-file-delete'; remove.type = 'button'; remove.title = 'Delete media'; remove.setAttribute('aria-label', `Delete ${file.name}`); remove.textContent = '×'; remove.contentEditable = 'false';
  card.append(link, remove);
  return card;
};
const lineBlocks = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'LI', 'BR']);
const insertFilesAfterLine = (editor, range, cards) => {
  const node = range.endContainer === editor
    ? editor.childNodes[range.endOffset - 1] || editor.firstChild
    : range.endContainer;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const block = element?.closest('p, div, h1, h2, h3, h4, h5, h6, blockquote, pre, li');
  let parent = editor;
  let next = null;
  if (block && block !== editor && editor.contains(block)) {
    if (block.tagName === 'LI') {
      parent = block;
    } else {
      parent = block.parentNode;
      next = block.nextSibling;
    }
  } else if (node && node !== editor) {
    let lineEnd = node;
    while (lineEnd.parentNode && lineEnd.parentNode !== editor) lineEnd = lineEnd.parentNode;
    while (lineEnd.nextSibling && !(lineEnd.nextSibling.nodeType === Node.ELEMENT_NODE && lineBlocks.has(lineEnd.nextSibling.tagName))) lineEnd = lineEnd.nextSibling;
    next = lineEnd.nextSibling;
    if (next?.nodeName === 'BR') next = next.nextSibling;
  }
  const fragment = document.createDocumentFragment();
  cards.forEach((card) => fragment.appendChild(card));
  parent.insertBefore(fragment, next);

  let continuation = next;
  if (continuation?.nodeName === 'UL' || continuation?.nodeName === 'OL') continuation = continuation.querySelector('li');
  if (!continuation || continuation.nodeName === 'BR' || continuation.nodeType === Node.ELEMENT_NODE && (continuation.classList.contains('inline-file-card') || continuation.contentEditable === 'false')) {
    continuation = document.createElement('div');
    continuation.appendChild(document.createElement('br'));
    parent.insertBefore(continuation, next);
  }
  const caret = document.createRange();
  caret.selectNodeContents(continuation);
  caret.collapse(true);
  const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(caret);
};
const renderEditorHtml = (html) => {
  const container = document.createElement('div');
  container.innerHTML = DOMPurify.sanitize(html || '');
  container.querySelectorAll('.inline-file-card').forEach((card) => card.setAttribute('contenteditable', 'false'));
  return container.innerHTML;
};
const inlineLegacyFiles = (content) => {
  if (!content?.files?.length) return content;
  const container = document.createElement('div');
  container.innerHTML = DOMPurify.sanitize(content.html || '');
  let changed = false;
  for (const card of container.querySelectorAll('.inline-file-card')) {
    if (card.contentEditable !== 'false') { card.contentEditable = 'false'; changed = true; }
  }
  for (const file of content.files) {
    const existing = [...container.querySelectorAll('[src], [href]')].find((node) => node.getAttribute('src') === file.url || node.getAttribute('href') === file.url);
    const existingCard = existing?.closest('.inline-file-card');
    if (existingCard) {
      if (existingCard.tagName === 'A') { existingCard.replaceWith(makeFileCard(file)); changed = true; }
      continue;
    }
    if (existing) { existing.replaceWith(makeFileCard(file)); changed = true; continue; }
    if (container.innerHTML.includes(file.url)) continue;
    container.append(document.createElement('br'), makeFileCard(file)); changed = true;
  }
  return changed ? { ...content, html: container.innerHTML } : content;
};

function App() {
  const [room, setRoom] = useState(new URLSearchParams(location.search).get('room') || '');
  const [codeInput, setCodeInput] = useState('');
  const [doc, setDoc] = useState(freshDoc);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeFormats, setActiveFormats] = useState(defaultFormats);
  const [wordCount, setWordCount] = useState(0);
  const editorRef = useRef(null);
  const channelRef = useRef(null);
  const saveTimer = useRef(null);
  const selectionRef = useRef(null);
  const uploadRangeRef = useRef(null);
  const beforeInputRef = useRef(null);
  const programmaticEditRef = useRef(false);
  const historyRef = useRef({ past: [], future: [], current: null, before: null, lastType: '', lastSelection: null });
  const roomKey = useMemo(() => room.toLowerCase(), [room]);

  useEffect(() => {
    document.title = room ? `${room} — Openpad` : 'Openpad — Shared Notes and Files Online';
    if (!room) return;
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, follow';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, [room]);

  const resetHistory = () => {
    historyRef.current = { past: [], future: [], current: null, before: null, lastType: '', lastSelection: null };
    selectionRef.current = null;
  };
  const selectionBookmark = (editor) => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return null;
    const range = selection.getRangeAt(0);
    const point = (node, offset) => {
      const path = [];
      while (node !== editor) {
        const parent = node.parentNode;
        if (!parent) return null;
        path.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
        node = parent;
      }
      return { path, offset };
    };
    return { start: point(range.startContainer, range.startOffset), end: point(range.endContainer, range.endOffset) };
  };
  const captureEdit = (files = doc.files) => {
    const editor = editorRef.current;
    return editor ? { html: editor.innerHTML, files: [...files], selection: selectionBookmark(editor) } : null;
  };
  const restoreBookmark = (editor, bookmark) => {
    const resolve = (point) => {
      let node = editor;
      for (const index of point.path) {
        if (!node.childNodes[index]) return null;
        node = node.childNodes[index];
      }
      const length = node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length;
      return [node, Math.min(point.offset, length)];
    };
    const range = document.createRange();
    const start = bookmark?.start && resolve(bookmark.start);
    const end = bookmark?.end && resolve(bookmark.end);
    if (start && end) { range.setStart(...start); range.setEnd(...end); }
    else { range.selectNodeContents(editor); range.collapse(false); }
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  };
  const beginEdit = () => { historyRef.current.before = captureEdit(); };
  const finishEdit = (files = doc.files, type = 'edit') => {
    const history = historyRef.current;
    const after = captureEdit(files);
    const before = history.before || history.current;
    history.before = null;
    if (!after) return;
    if (!before || (before.html === after.html && JSON.stringify(before.files) === JSON.stringify(after.files))) {
      history.current = after; return;
    }
    const selectionWasCollapsed = before.selection && JSON.stringify(before.selection.start) === JSON.stringify(before.selection.end);
    const canGroup = ['insertText', 'deleteContentBackward', 'deleteContentForward'].includes(type)
      && history.lastType === type
      && history.current?.html === before.html
      && selectionWasCollapsed
      && JSON.stringify(history.lastSelection) === JSON.stringify(before.selection);
    if (!canGroup) {
      history.past.push(before);
      if (history.past.length > 100) history.past.shift();
    }
    history.future = []; history.current = after; history.lastType = type; history.lastSelection = after.selection;
  };
  const moveHistory = (direction) => {
    const editor = editorRef.current;
    const history = historyRef.current;
    const from = direction === 'undo' ? history.past : history.future;
    const to = direction === 'undo' ? history.future : history.past;
    if (!editor || !from.length) return;
    const target = from.pop();
    const current = captureEdit();
    if (current) to.push(current);
    history.before = null; history.lastType = ''; history.lastSelection = null;
    editor.innerHTML = renderEditorHtml(target.html);
    editor.focus(); restoreBookmark(editor, target.selection);
    history.current = captureEdit(target.files);
    setDoc((previous) => ({ ...previous, files: target.files }));
    rememberSelection(); updateContent(editor.innerHTML, target.files);
  };

  const loadRoom = useCallback(async (roomCode) => {
    const code = cleanCode(roomCode);
    if (!code) return;
    resetHistory();
    setBusy(true); setNotice(''); setActiveFormats(defaultFormats()); setRoom(code); setCodeInput(code);
    const nextUrl = new URL(location.href); nextUrl.searchParams.set('room', code); history.replaceState({}, '', nextUrl);
    if (!supabase) {
      const local = localStorage.getItem(`roompad:${code}`);
      const saved = local ? JSON.parse(local) : freshDoc();
      const loaded = inlineLegacyFiles(saved.html === starterHtml ? { ...saved, html: '' } : saved);
      setDoc(loaded);
      if (local && loaded !== saved) localStorage.setItem(`roompad:${code}`, JSON.stringify(loaded));
      setConnected(false); setNotice('Local preview — add Supabase settings to share with other people.');
      setBusy(false); return;
    }
    const { data, error } = await supabase.rpc('room_get', { room_code: code });
    if (error) { setNotice(`Could not open room: ${error.message}`); setDoc(freshDoc()); }
    else if (data) {
      const loaded = inlineLegacyFiles(data.html === starterHtml ? { ...data, html: '' } : data);
      setDoc(loaded);
      if (loaded !== data) await supabase.rpc('room_save', { room_code: code, room_content: loaded });
    }
    else {
      const initial = freshDoc();
      const { error: insertError } = await supabase.rpc('room_save', { room_code: code, room_content: initial });
      if (insertError) setNotice(`Could not create room: ${insertError.message}`);
      setDoc(initial);
    }
    const ch = supabase.channel(`room:${code}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'document' }, ({ payload }) => {
        if (payload?.content && editorRef.current && document.activeElement !== editorRef.current) {
          resetHistory();
          setDoc(payload.content); editorRef.current.innerHTML = renderEditorHtml(payload.content.html || '');
        }
      }).subscribe((status) => setConnected(status === 'SUBSCRIBED'));
    channelRef.current = ch;
    setBusy(false);
  }, []);

  useEffect(() => { if (room) loadRoom(room); return () => { if (channelRef.current) supabase?.removeChannel(channelRef.current); }; }, []); // initial URL room
  useEffect(() => { setWordCount(countWords(doc.html)); }, [doc.html]);

  const updateContent = (html, files = doc.files) => {
    setWordCount(countWords(html));
    const next = { ...doc, html: DOMPurify.sanitize(html.replace(/\u200B/g, '')), files };
    if (!roomKey) return;
    localStorage.setItem(`roompad:${roomKey}`, JSON.stringify(next));
    if (!supabase) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const { error } = await supabase.rpc('room_save', { room_code: roomKey, room_content: next });
      if (error) setNotice(`Save failed: ${error.message}`);
      else { setNotice(''); channelRef.current?.send({ type: 'broadcast', event: 'document', payload: { content: next } }); }
    }, 450);
  };

  const rememberSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      selectionRef.current = selection.getRangeAt(0).cloneRange();
      const history = historyRef.current;
      if (!history.before && history.current?.html === editor.innerHTML) {
        const bookmark = selectionBookmark(editor);
        if (JSON.stringify(bookmark) !== JSON.stringify(history.lastSelection)) history.lastType = '';
        history.current.selection = bookmark;
      }
      const next = {
        bold: isFormatActive(selection.anchorNode, 'bold'),
        italic: isFormatActive(selection.anchorNode, 'italic'),
        underline: isFormatActive(selection.anchorNode, 'underline'),
        strike: isFormatActive(selection.anchorNode, 'strike'),
        ...selectionDocumentFormats(selection.anchorNode),
      };
      setActiveFormats((current) => Object.keys(next).every((key) => current[key] === next[key]) ? current : next);
    }
  };
  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    editor.focus({ preventScroll: true });
    const savedRange = selectionRef.current;
    if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }
    const selection = window.getSelection();
    return selection?.rangeCount ? selection.getRangeAt(0) : null;
  };
  const isFormatActive = (node, kind) => {
    let element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    if (!element) return false;
    if (kind === 'bold') return Number.parseInt(getComputedStyle(element).fontWeight, 10) >= 600 || getComputedStyle(element).fontWeight === 'bold';
    if (kind === 'italic') return getComputedStyle(element).fontStyle === 'italic';
    if (kind === 'strike' && document.activeElement === editorRef.current && window.getSelection()?.isCollapsed) return document.queryCommandState('strikeThrough');
    while (element && editorRef.current?.contains(element)) {
      const decoration = element.style?.textDecorationLine || element.style?.textDecoration;
      if (kind === 'underline' && (decoration?.includes('underline') || element.tagName === 'U')) return true;
      if (kind === 'strike' && (decoration?.includes('line-through') || ['S', 'STRIKE', 'DEL'].includes(element.tagName))) return true;
      element = element.parentElement;
    }
    return false;
  };
  const selectionDocumentFormats = (node) => {
    const editor = editorRef.current;
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    const withinEditor = (match) => match && editor?.contains(match) ? match : null;
    const list = withinEditor(element?.closest('ul, ol'));
    const size = withinEditor(element?.closest('font[size]'));
    const alignment = element && getComputedStyle(element).textAlign;
    const cursorSize = document.activeElement === editor && window.getSelection()?.isCollapsed ? document.queryCommandValue('fontSize') : null;
    const sizeValue = cursorSize || size?.getAttribute('size');
    const cursorFont = document.activeElement === editor && window.getSelection()?.isCollapsed ? document.queryCommandValue('fontName') : null;
    const fontFamily = (cursorFont || (element && getComputedStyle(element).fontFamily) || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
    return {
      font: fontChoices.find((choice) => choice.name.toLowerCase() === fontFamily.toLowerCase())?.name || 'Arial',
      size: ['2', '3', '4', '5'].includes(sizeValue) ? sizeValue : '3',
      align: alignment === 'center' || alignment === 'right' ? alignment : 'left',
      list: list?.tagName.toLowerCase() || '',
    };
  };
  const toggleInlineFormat = (kind) => {
    const range = restoreSelection();
    const editor = editorRef.current;
    if (!range || !editor) return;
    beginEdit();
    const active = isFormatActive(range.startContainer, kind);
    const mark = document.createElement('span');
    const styles = kind === 'bold' ? (active ? 'font-weight: normal' : 'font-weight: bold')
      : kind === 'italic' ? (active ? 'font-style: normal' : 'font-style: italic')
        : (active ? 'text-decoration: none' : 'text-decoration: underline');
    mark.setAttribute('style', styles);
    if (range.collapsed) {
      mark.appendChild(document.createTextNode('\u200B'));
      range.insertNode(mark);
      const selection = window.getSelection();
      const caret = document.createRange();
      caret.setStart(mark.firstChild, 1);
      caret.collapse(true);
      selection.removeAllRanges(); selection.addRange(caret);
    } else {
      mark.appendChild(range.extractContents());
      range.insertNode(mark);
      const selection = window.getSelection();
      const selected = document.createRange();
      selected.selectNodeContents(mark);
      selection.removeAllRanges(); selection.addRange(selected);
    }
    finishEdit(); rememberSelection();
    updateContent(editor.innerHTML);
  };
  const runEditorCommands = (commands) => {
    const range = restoreSelection();
    const editor = editorRef.current;
    if (!range || !editor || !editor.contains(range.commonAncestorContainer)) return;
    beginEdit();
    programmaticEditRef.current = true;
    try {
      for (const [command, value] of commands) document.execCommand(command, false, value ?? null);
    } finally {
      programmaticEditRef.current = false;
    }
    finishEdit(); historyRef.current.lastType = ''; rememberSelection(); updateContent(editor.innerHTML);
  };
  const doFormat = (command, value) => {
    if (['bold', 'italic', 'underline'].includes(command)) toggleInlineFormat(command);
    else if (command === 'clear') {
      const list = selectionDocumentFormats(window.getSelection()?.anchorNode).list;
      const commands = [['removeFormat']];
      if (list) commands.push([list === 'ol' ? 'insertOrderedList' : 'insertUnorderedList']);
      commands.push(['formatBlock', 'p'], ['justifyLeft']);
      runEditorCommands(commands);
    } else runEditorCommands([[command, value]]);
  };
  const uploadFiles = async (event) => {
    const picked = [...event.target.files]; event.target.value = '';
    if (!picked.length || !roomKey) return;
    if (!supabase) { setNotice('Uploads need Supabase configured.'); return; }
    const editor = editorRef.current;
    const insertionRange = uploadRangeRef.current || selectionRef.current?.cloneRange();
    uploadRangeRef.current = null;
    setBusy(true);
    const added = [];
    for (const file of picked) {
      const path = `${encodeURIComponent(roomKey)}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`;
      const { error } = await supabase.storage.from('room-media').upload(path, file, { upsert: false });
      if (error) { setNotice(`Upload failed: ${error.message}`); continue; }
      const { data } = supabase.storage.from('room-media').getPublicUrl(path);
      added.push({ name: file.name, type: file.type, url: data.publicUrl, path });
    }
    if (added.length && editor && editorRef.current === editor) {
      const range = insertionRange && editor.contains(insertionRange.commonAncestorContainer) ? insertionRange.cloneRange() : document.createRange();
      if (!insertionRange || !editor.contains(range.commonAncestorContainer)) { range.selectNodeContents(editor); range.collapse(false); }
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      editor.focus({ preventScroll: true });
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      beginEdit();
      insertFilesAfterLine(editor, range, added.map(makeFileCard));
      finishEdit([...doc.files, ...added]); rememberSelection();
      window.scrollTo(scrollX, scrollY);
      requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - scrollY) > 1 || Math.abs(window.scrollX - scrollX) > 1) window.scrollTo(scrollX, scrollY);
      });
      const next = { ...doc, html: DOMPurify.sanitize(editor.innerHTML.replace(/\u200B/g, '')), files: [...doc.files, ...added] };
      setDoc((previous) => ({ ...previous, files: next.files })); localStorage.setItem(`roompad:${roomKey}`, JSON.stringify(next));
      clearTimeout(saveTimer.current);
      const { error } = await supabase.rpc('room_save', { room_code: roomKey, room_content: next });
      if (!error) channelRef.current?.send({ type: 'broadcast', event: 'document', payload: { content: next } });
    } else if (added.length) {
      setNotice('The room changed before the files could be added.');
    }
    setBusy(false);
  };

  const copyLink = async () => { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1600); };
  const removeInlineFile = async (button) => {
    const card = button.closest('.inline-file-card');
    const editor = editorRef.current;
    if (!card || !editor || !window.confirm('Delete this media from the room and Supabase storage? This cannot be undone.')) return;
    const path = card.dataset.path;
    if (supabase) {
      const file = doc.files.find((entry) => entry.path === path);
      if (!file?.path) { setNotice('Could not identify this stored file.'); return; }
      const { error } = await supabase.functions.invoke('delete-room-media', { body: { room_code: roomKey, object_path: file.path } });
      if (error) { setNotice(`Could not delete media from storage: ${error.message}`); return; }
    }
    const remainingFiles = doc.files.filter((file) => file.path !== path);
    card.remove();
    resetHistory();
    const next = { ...doc, html: DOMPurify.sanitize(editor.innerHTML.replace(/\u200B/g, '')), files: remainingFiles };
    setDoc(next); localStorage.setItem(`roompad:${roomKey}`, JSON.stringify(next));
    if (!supabase) return;
    const { error } = await supabase.rpc('room_save', { room_code: roomKey, room_content: next });
    if (error) setNotice(`Could not remove media: ${error.message}`);
    else channelRef.current?.send({ type: 'broadcast', event: 'document', payload: { content: next } });
  };
  const openInlineFile = (event) => {
    const target = event.target.nodeType === Node.ELEMENT_NODE ? event.target : event.target.parentElement;
    const deleteButton = target?.closest('.inline-file-delete');
    if (deleteButton) { event.preventDefault(); event.stopPropagation(); removeInlineFile(deleteButton); return; }
    const link = target?.closest('a.inline-file-link');
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    const opened = window.open(link.href, '_blank');
    if (opened) opened.opener = null;
    else window.location.assign(link.href);
  };
  const keepInlineFileReadOnly = (event) => {
    const target = event.target.nodeType === Node.ELEMENT_NODE ? event.target : event.target.parentElement;
    if (target?.closest('.inline-file-card')) event.preventDefault();
  };
  const blockTypingIntoFileCard = (event) => {
    if (programmaticEditRef.current) return;
    const type = event.inputType;
    if (type === 'historyUndo' || type === 'historyRedo') {
      event.preventDefault(); moveHistory(type === 'historyUndo' ? 'undo' : 'redo'); return;
    }
    const selection = window.getSelection();
    const node = selection?.anchorNode;
    const target = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    if (target?.closest('.inline-file-card')) { event.preventDefault(); return; }
    beginEdit();
  };
  beforeInputRef.current = blockTypingIntoFileCard;
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const handleBeforeInput = (event) => beforeInputRef.current?.(event);
    editor.addEventListener('beforeinput', handleBeforeInput);
    return () => editor.removeEventListener('beforeinput', handleBeforeInput);
  }, [room]);
  const handleEditorKeyDown = (event) => {
    const editor = editorRef.current;
    if (!editor) return;
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'z' || (key === 'y' && event.ctrlKey && !event.metaKey)) {
        event.preventDefault(); moveHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo'); return;
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      const range = document.createRange(); range.selectNodeContents(editor);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      rememberSelection();
      return;
    }
    if (!['Backspace', 'Delete'].includes(event.key)) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const selected = selection.getRangeAt(0);
    const wholeEditor = document.createRange(); wholeEditor.selectNodeContents(editor);
    const selectsAll = selected.compareBoundaryPoints(Range.START_TO_START, wholeEditor) <= 0
      && selected.compareBoundaryPoints(Range.END_TO_END, wholeEditor) >= 0;
    if (!selectsAll) return;
    event.preventDefault();
    beginEdit();
    editor.replaceChildren();
    selection.removeAllRanges();
    selectionRef.current = null;
    finishEdit([]);
    setDoc((current) => ({ ...current, files: [] }));
    setActiveFormats(defaultFormats());
    updateContent('', []);
  };
  const createRoom = () => { const code = cleanCode(codeInput); if (code) loadRoom(code); };
  const leaveRoom = () => { resetHistory(); if (channelRef.current) supabase?.removeChannel(channelRef.current); channelRef.current = null; setRoom(''); setCodeInput(''); setDoc(freshDoc()); setActiveFormats(defaultFormats()); history.replaceState({}, '', location.pathname); setConnected(false); };

  return <main className="shell">
    <header className="topbar"><a className="brand" href="/" onClick={(e) => { e.preventDefault(); leaveRoom(); }}><span className="brand-mark">o.</span> openpad</a><span className="top-spacer"/><span className={`connection ${connected ? 'online' : ''}`}><i/>{connected ? 'Live' : supabase ? 'Connecting…' : 'Local mode'}</span></header>
    {!room ? <section className="welcome welcome-join"><div className="welcome-intro"><h1>Share notes and files with Openpad</h1><p>Create a room to write and format notes together, share files, and see updates live. Anyone with the room code can join without logging in.</p></div><form className="join-form" onSubmit={(e) => { e.preventDefault(); createRoom(); }}><div className="join-row"><label className="domain" htmlFor="room-code">Room code</label><input id="room-code" aria-label="Room name" autoComplete="off" placeholder="your-room-name" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} /><button disabled={!codeInput.trim() || busy}>{busy ? 'Opening…' : 'Go!'}</button></div><div className="login-note">No login required</div></form>{!supabase && <p className="setup-note">Local preview only. Add Supabase settings to share rooms across devices.</p>}</section> : <section className="workspace">
      <div className="roombar"><div><button className="back" onClick={leaveRoom}>←</button><strong>{room}</strong></div><div className="room-actions"><button className="share-button" onClick={copyLink}>{copied ? 'Copied!' : '↗ Share room'}</button></div></div>
      {notice && <div className="notice">{notice}</div>}
      <div className="canvas">
        <div className="toolbar" aria-label="Document formatting">
          <div className="toolbar-group toolbar-selects">
            <select aria-label="Font family" title="Font family" value={activeFormats.font} style={{ fontFamily: fontChoices.find((choice) => choice.name === activeFormats.font)?.stack }} onMouseDown={rememberSelection} onChange={(event) => doFormat('fontName', event.target.value)}>
              {fontChoices.map((choice) => <option key={choice.name} value={choice.name} style={{ fontFamily: choice.stack }}>{choice.name}</option>)}
            </select>
            <select aria-label="Text size" title="Text size" value={activeFormats.size} onMouseDown={rememberSelection} onChange={(event) => doFormat('fontSize', event.target.value)}>
              <option value="2">Small</option>
              <option value="3">Normal</option>
              <option value="4">Large</option>
              <option value="5">Extra large</option>
            </select>
          </div>
          <span className="divider"/>
          <div className="toolbar-group">
            <ToolbarButton label="Bold" active={activeFormats.bold} onClick={() => doFormat('bold')}><b>B</b></ToolbarButton>
            <ToolbarButton label="Italic" active={activeFormats.italic} onClick={() => doFormat('italic')}><i>I</i></ToolbarButton>
            <ToolbarButton label="Underline" active={activeFormats.underline} onClick={() => doFormat('underline')}><u>U</u></ToolbarButton>
            <ToolbarButton label="Strikethrough" active={activeFormats.strike} onClick={() => doFormat('strikeThrough')}><s>S</s></ToolbarButton>
          </div>
          <span className="divider"/>
          <div className="toolbar-group">
            <ToolbarButton label="Align left" active={activeFormats.align === 'left'} onClick={() => doFormat('justifyLeft')}><ToolbarIcon name="left"/></ToolbarButton>
            <ToolbarButton label="Align center" active={activeFormats.align === 'center'} onClick={() => doFormat('justifyCenter')}><ToolbarIcon name="center"/></ToolbarButton>
            <ToolbarButton label="Align right" active={activeFormats.align === 'right'} onClick={() => doFormat('justifyRight')}><ToolbarIcon name="right"/></ToolbarButton>
          </div>
          <span className="divider"/>
          <div className="toolbar-group">
            <ToolbarButton label="Bullet list" active={activeFormats.list === 'ul'} onClick={() => doFormat('insertUnorderedList')}><ToolbarIcon name="bullets"/></ToolbarButton>
            <ToolbarButton label="Numbered list" active={activeFormats.list === 'ol'} onClick={() => doFormat('insertOrderedList')}><ToolbarIcon name="numbers"/></ToolbarButton>
            <ToolbarButton label="Clear formatting" onClick={() => doFormat('clear')}><ToolbarIcon name="clear"/></ToolbarButton>
          </div>
          <span className="divider"/>
          <label className="upload-button" title="Add files" onMouseDown={(event) => { rememberSelection(); event.preventDefault(); }}>＋ Add files<input type="file" multiple onClick={() => { uploadRangeRef.current = selectionRef.current?.cloneRange() || null; }} onChange={uploadFiles}/></label>
        </div>
        <article className="editor" ref={editorRef} contentEditable suppressContentEditableWarning onFocus={() => { if (!historyRef.current.current) historyRef.current.current = captureEdit(); }} onBlur={() => { historyRef.current.lastType = ''; }} onMouseDown={keepInlineFileReadOnly} onKeyDown={handleEditorKeyDown} onClick={openInlineFile} onInput={(e) => { if (programmaticEditRef.current) return; finishEdit(doc.files, e.nativeEvent?.inputType || 'edit'); rememberSelection(); updateContent(e.currentTarget.innerHTML); }} onMouseUp={rememberSelection} onKeyUp={rememberSelection} dangerouslySetInnerHTML={{ __html: renderEditorHtml(doc.html) }} />
      </div><div className="workspace-foot"><span>Openpad saves as you write. Room codes are public links; avoid sharing sensitive information.</span><span className="word-count">{wordCount} {wordCount === 1 ? 'word' : 'words'}</span></div>
    </section>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
