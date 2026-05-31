import './style.css';
import feedbackDB from './database.json';

// ─────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────
let db = [...feedbackDB];

// ─────────────────────────────────────────────
// STOP WORDS
// ─────────────────────────────────────────────
const STOP_WORDS = new Set([
  'a','an','the','is','it','its','in','on','at','to','for','of','and','or',
  'but','not','with','this','that','are','was','were','be','been','being',
  'have','has','had','do','does','did','will','would','could','should','may',
  'might','shall','can','what','how','when','where','who','which','why','me',
  'my','we','our','you','your','they','their','there','then','than','i','us',
  'him','her','he','she','more','any','some','all','each','one','two','if',
  'about','after','before','like','just','so','up','out','get','got','give',
  'let','new','old','need','want','use','used','make','made','way','way',
  'please','tell','know','show','go','going','goes'
]);

// ─────────────────────────────────────────────
// SEARCH ENGINE
// ─────────────────────────────────────────────
function extractKeywords(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w));
}

function scoreEntry(entry, keywords) {
  const questionText = entry.question.toLowerCase();
  const answerText = entry.answer.toLowerCase();
  const tagsText = entry.tags.join(' ').toLowerCase();
  let score = 0;

  for (const kw of keywords) {
    // Full word in question → high weight
    if (new RegExp(`\\b${kw}\\b`).test(questionText)) score += 3;
    // Full word in tag → medium-high weight
    const tagMatch = entry.tags.some(t => t.toLowerCase().includes(kw) || kw.includes(t.toLowerCase().replace(/\s+/g,'')));
    if (tagMatch) score += 2.5;
    // Partial question match
    if (questionText.includes(kw)) score += 1.5;
    // Partial tag match
    if (tagsText.includes(kw)) score += 1;
    // In answer
    if (answerText.includes(kw)) score += 0.5;
  }
  return score;
}

function searchDatabase(query) {
  const keywords = extractKeywords(query);
  if (keywords.length === 0) return { keywords, results: [] };

  const scored = db
    .map(entry => ({ entry, score: scoreEntry(entry, keywords) }))
    .filter(({ score }) => score > 1.5)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.entry.timestamp) - new Date(a.entry.timestamp);
    });

  return { keywords, results: scored };
}

// ─────────────────────────────────────────────
// RESPONSE BUILDER
// ─────────────────────────────────────────────
function buildResponse(query) {
  const { keywords, results } = searchDatabase(query);

  if (results.length === 0) {
    return {
      keywords,
      html: `<p>I couldn't find any relevant information in the feedback database for your question.</p>`
    };
  }

  if (results.length === 1 || results[0].score >= results[1]?.score * 1.8) {
    // Single best match
    const { entry } = results[0];
    return {
      keywords,
      html: `
        <div class="answer-header">
          <svg class="answer-header-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
          <span class="answer-header-text">Match Found</span>
        </div>
        <div class="answer-body">${escapeHtml(entry.answer)}</div>
        <div class="answer-tags">
          ${entry.tags.map(t => `<span class="answer-tag">${escapeHtml(t)}</span>`).join('')}
        </div>
      `
    };
  }

  // Multiple matches — synthesize
  const top = results.slice(0, 3);
  return {
    keywords,
    html: `
      <div class="answer-header">
        <svg class="answer-header-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <span class="answer-header-text">${top.length} Relevant Results Found</span>
      </div>
      <p class="answer-multi-label">Here's a synthesized overview:</p>
      ${top.map(({ entry }) => `
        <div class="answer-section">
          <strong style="color:var(--indigo-400);font-size:13px;display:block;margin-bottom:4px;">
            ${escapeHtml(entry.question)}
          </strong>
          <span style="font-size:13.5px;color:var(--text-secondary);">${escapeHtml(entry.answer)}</span>
        </div>
      `).join('')}
      <div class="answer-tags">
        ${[...new Set(top.flatMap(r => r.entry.tags))].slice(0, 8)
          .map(t => `<span class="answer-tag">${escapeHtml(t)}</span>`).join('')}
      </div>
    `
  };
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─────────────────────────────────────────────
// CHAT UI
// ─────────────────────────────────────────────
const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const searchTermsDisplay = document.getElementById('search-terms-display');

function appendMessage(role, htmlContent) {
  const isUser = role === 'user';
  const div = document.createElement('div');
  div.className = `message ${isUser ? 'message-user' : 'message-bot'}`;

  const avatarSvg = isUser
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

  div.innerHTML = `
    <div class="message-avatar">${avatarSvg}</div>
    <div class="message-bubble">${htmlContent}</div>
  `;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return div;
}

function showTypingIndicator() {
  const div = document.createElement('div');
  div.className = 'message message-bot typing-indicator';
  div.id = 'typing-indicator';
  div.innerHTML = `
    <div class="message-avatar">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
        <line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
    </div>
    <div class="message-bubble">
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
    </div>
  `;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function removeTypingIndicator() {
  const el = document.getElementById('typing-indicator');
  if (el) el.remove();
}

function showSearchTerms(keywords) {
  searchTermsDisplay.innerHTML = '';
  if (keywords.length === 0) return;
  const label = document.createElement('span');
  label.className = 'search-label';
  label.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:12px;height:12px"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> Searched:`;
  searchTermsDisplay.appendChild(label);
  keywords.forEach(kw => {
    const pill = document.createElement('span');
    pill.className = 'search-term-pill';
    pill.textContent = kw;
    searchTermsDisplay.appendChild(pill);
  });
}

async function handleSend(queryText) {
  const query = queryText || chatInput.value.trim();
  if (!query) return;

  chatInput.value = '';
  autoResizeTextarea();
  searchTermsDisplay.innerHTML = '';

  appendMessage('user', `<p>${escapeHtml(query)}</p>`);
  showTypingIndicator();

  // Simulate a brief think time
  await new Promise(r => setTimeout(r, 700 + Math.random() * 400));

  removeTypingIndicator();
  const { keywords, html } = buildResponse(query);
  showSearchTerms(keywords);
  appendMessage('bot', html);
}

sendBtn.addEventListener('click', () => handleSend());
chatInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
});

// Auto-resize textarea
function autoResizeTextarea() {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
}
chatInput.addEventListener('input', autoResizeTextarea);

// Suggestion chips
document.querySelectorAll('.suggestion-chip').forEach(chip => {
  chip.addEventListener('click', () => handleSend(chip.dataset.q));
});

// ─────────────────────────────────────────────
// DATABASE PANEL
// ─────────────────────────────────────────────
const dbGrid = document.getElementById('db-grid');
const dbSearch = document.getElementById('db-search');
const dbCount = document.getElementById('db-count');

function renderDbGrid(filter = '') {
  const filtered = filter
    ? db.filter(e =>
        e.question.toLowerCase().includes(filter.toLowerCase()) ||
        e.answer.toLowerCase().includes(filter.toLowerCase()) ||
        e.tags.some(t => t.toLowerCase().includes(filter.toLowerCase()))
      )
    : db;

  dbCount.textContent = `${db.length} entr${db.length === 1 ? 'y' : 'ies'}`;

  if (filtered.length === 0) {
    dbGrid.innerHTML = `
      <div class="db-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <p>No entries match your search.</p>
      </div>`;
    return;
  }

  dbGrid.innerHTML = filtered.map(entry => `
    <div class="db-card">
      <div class="db-card-id"># ${escapeHtml(entry.id)}</div>
      <div class="db-card-question">${escapeHtml(entry.question)}</div>
      <div class="db-card-answer">${escapeHtml(entry.answer)}</div>
      <div class="db-card-tags">
        ${entry.tags.map(t => `<span class="db-tag">${escapeHtml(t)}</span>`).join('')}
      </div>
    </div>
  `).join('');
}

dbSearch.addEventListener('input', e => renderDbGrid(e.target.value));

// ─────────────────────────────────────────────
// ADD ENTRY MODAL
// ─────────────────────────────────────────────
const modalOverlay = document.getElementById('modal-overlay');
const addEntryBtn = document.getElementById('add-entry-btn');
const modalClose = document.getElementById('modal-close');
const modalCancel = document.getElementById('modal-cancel');
const modalSave = document.getElementById('modal-save');
const newQuestion = document.getElementById('new-question');
const newAnswer = document.getElementById('new-answer');
const newTags = document.getElementById('new-tags');

function openModal() { modalOverlay.classList.add('open'); newQuestion.focus(); }
function closeModal() {
  modalOverlay.classList.remove('open');
  newQuestion.value = '';
  newAnswer.value = '';
  newTags.value = '';
}

addEntryBtn.addEventListener('click', openModal);
modalClose.addEventListener('click', closeModal);
modalCancel.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });

modalSave.addEventListener('click', () => {
  const q = newQuestion.value.trim();
  const a = newAnswer.value.trim();
  const t = newTags.value.trim();

  if (!q || !a) {
    [newQuestion, newAnswer].forEach(el => {
      if (!el.value.trim()) {
        el.style.borderColor = 'var(--rose-400)';
        setTimeout(() => el.style.borderColor = '', 1500);
      }
    });
    return;
  }

  const entry = {
    id: `fb-${String(db.length + 1).padStart(3, '0')}`,
    question: q,
    answer: a,
    tags: t ? t.split(',').map(s => s.trim()).filter(Boolean) : [],
    timestamp: new Date().toISOString()
  };

  db.push(entry);
  closeModal();
  renderDbGrid(dbSearch.value);
});

// ─────────────────────────────────────────────
// TABS
// ─────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    const panelId = `panel-${btn.dataset.tab}`;
    document.getElementById(panelId).classList.add('active');
  });
});

// ─────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────
renderDbGrid();
