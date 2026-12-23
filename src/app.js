'use strict';

/* =========================================================
   1C AI Assistant — app.js
   Single source of truth for all site behavior.
   ========================================================= */

// -----------------------------------------------------------------
// Config
// -----------------------------------------------------------------
// URL of the chat bot: a Cloudflare Worker (src/worker.js) that runs the model on
// Workers AI. index.html sets window.CHAT_ENDPOINT. See DEPLOY.md.
const CHAT_ENDPOINT = window.CHAT_ENDPOINT || '/api/chat';

const MAX_HISTORY_MESSAGES = 20;
const CHAT_TIMEOUT_MS = 45_000; // the Worker itself gives up after 30 s

// -----------------------------------------------------------------
// i18n
// -----------------------------------------------------------------
const i18n = {
  ru: {
    nav_features: 'Возможности',
    nav_install: 'Установка',
    nav_answers: 'Ответы',
    hero_title: 'ИИ-ассистент для 1С:Предприятия',
    hero_subtitle: 'Встройте искусственный интеллект в вашу учётную систему. Общайтесь с LLM прямо из интерфейса 1С.',
    hero_cta: 'Начать использовать',
    features_title: 'Возможности',
    install_title: 'Установка',
    chat_subtitle: 'Ответы на вопросы по проекту',
    chat_placeholder: 'Спросите о проекте…',
    chat_disclaimer: 'Вопросы обрабатывает ИИ в Cloudflare Workers\u00a0AI. Не отправляйте конфиденциальные данные и проверяйте ответы.',
    chat_welcome: 'Привет! Я ИИ-ассистент проекта 1C\u00a0AI\u00a0Assistant.\n\nЗадавайте вопросы по проекту, установке и настройке.',
    chat_error: 'Не удалось подключиться к серверу. Попробуйте ещё раз.',
    chat_timeout: 'Ответ не пришёл вовремя. Попробуйте ещё раз.',
    copy_code: 'Копировать код',
    skip: 'Перейти к содержимому',
    flow_label: 'Как это работает',
    flow_1c_title: '1С:Предприятие',
    flow_1c: 'расширение «ИИ\u00a0Ассистент»',
    flow_gateway_title: 'Go-шлюз',
    flow_gateway: 'на вашем сервере',
    flow_llm_title: 'Языковая модель',
    flow_llm: 'и инструменты MCP',
    suggestions: ['Что умеет ассистент?', 'Как установить?', 'Куда уходят данные?'],
    features: [
      { title: 'Чат с ИИ внутри 1С', desc: 'Общайтесь с языковой моделью, не покидая интерфейс конфигурации.' },
      { title: 'Контекст объекта', desc: 'Задавайте вопросы по текущему справочнику, документу или отчёту.' },
      { title: 'Работа с изображениями', desc: 'Прикрепляйте скриншоты и документы для анализа.' },
      { title: 'On-premise шлюз', desc: 'Работает на вашем сервере. С локальной моделью данные не покидают инфраструктуру.' },
      { title: 'Поддержка MCP', desc: 'Интеграция с инструментами через Model Context Protocol.' },
      { title: 'История чата', desc: 'Все ответы сохраняются для повторного просмотра.' },
    ],
    send_label: 'Отправить',
    install: [
      'Импортируйте расширение CFE в конфигурацию 1С',
      'Разверните и запустите Go-шлюз на вашем сервере',
      'Укажите адрес шлюза в настройках 1С',
      'Откройте форму чата и начните диалог с ИИ',
    ],
  },
  en: {
    nav_features: 'Features',
    nav_install: 'Installation',
    nav_answers: 'Answers',
    hero_title: 'AI Assistant for 1C:Enterprise',
    hero_subtitle: 'Integrate artificial intelligence into your accounting system. Chat with LLM directly from the 1C interface.',
    hero_cta: 'Get Started',
    features_title: 'Features',
    install_title: 'Installation',
    chat_subtitle: 'Answers about the project',
    chat_placeholder: 'Ask about the project…',
    chat_disclaimer: "Questions are processed by AI on Cloudflare Workers\u00a0AI. Don't send confidential data, and verify the answers.",
    chat_welcome: "Hello! I'm the 1C\u00a0AI\u00a0Assistant.\n\nAsk questions about the project, installation and setup.",
    chat_error: 'Failed to reach the server. Please try again.',
    chat_timeout: 'The answer took too long. Please try again.',
    copy_code: 'Copy code',
    skip: 'Skip to content',
    flow_label: 'How it works',
    flow_1c_title: '1C:Enterprise',
    flow_1c: '“AI\u00a0Assistant” extension',
    flow_gateway_title: 'Go gateway',
    flow_gateway: 'on your server',
    flow_llm_title: 'Language model',
    flow_llm: 'and MCP tools',
    suggestions: ['What can it do?', 'How do I install it?', 'Where does my data go?'],
    features: [
      { title: 'AI Chat in 1C', desc: 'Communicate with the language model without leaving the configuration interface.' },
      { title: 'Object Context', desc: 'Ask questions about the current catalog, document, or report.' },
      { title: 'Image Support', desc: 'Attach screenshots and documents for analysis.' },
      { title: 'On-premise Gateway', desc: 'Runs on your server. With a local model, your data never leaves your infrastructure.' },
      { title: 'MCP Support', desc: 'Integration with tools via Model Context Protocol.' },
      { title: 'Chat History', desc: 'All responses are saved for later review.' },
    ],
    send_label: 'Send',
    install: [
      'Import the CFE extension into your 1C configuration',
      'Deploy and run the Go gateway on your server',
      'Specify the gateway address in 1C settings',
      'Open the chat form and start a dialogue with AI',
    ],
  },
};

const SUPPORTED_LANGS = Object.keys(i18n);

function getInitialLang() {
  let saved;
  try { saved = localStorage.getItem('lang'); } catch { /* localStorage may throw in some environments */ }
  return SUPPORTED_LANGS.includes(saved) ? saved : 'ru';
}

let lang = getInitialLang();
let chatHistory = [];
let isSending = false;

function t(key) {
  return (i18n[lang] && i18n[lang][key]) || key;
}

// -----------------------------------------------------------------
// DOM refs (queried once)
// -----------------------------------------------------------------
const el = {
  navbar: document.getElementById('navbar'),
  langBtn: document.getElementById('langBtn'),
  featuresGrid: document.getElementById('features-grid'),
  installSteps: document.getElementById('install-steps'),
  chatMessages: document.getElementById('chatMessages'),
  chatInput: document.getElementById('chatInput'),
  suggestions: document.getElementById('suggestions'),
  sendBtn: document.getElementById('sendBtn'),
};

// -----------------------------------------------------------------
// Rendering: static content
// -----------------------------------------------------------------
function renderFeatures() {
  el.featuresGrid.replaceChildren(...i18n[lang].features.map(({ title, desc }) => {
    const card = document.createElement('div');
    card.className = 'card';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const text = document.createElement('p');
    text.textContent = desc;
    card.append(heading, text);
    return card;
  }));
}

function renderInstall() {
  el.installSteps.replaceChildren(...i18n[lang].install.map((stepText, i) => {
    const step = document.createElement('li');
    step.className = 'step';
    const num = document.createElement('span');
    num.className = 'step-num';
    num.setAttribute('aria-hidden', 'true'); // the list already numbers it
    num.textContent = String(i + 1).padStart(2, '0');
    const text = document.createElement('span');
    text.className = 'step-text';
    text.textContent = stepText;
    step.append(num, text);
    return step;
  }));
}

// Example questions, offered until the visitor asks one of their own.
function renderSuggestions() {
  el.suggestions.hidden = chatHistory.length > 1 || isSending;
  el.suggestions.replaceChildren(...i18n[lang].suggestions.map((question) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suggestion';
    button.textContent = question;
    return button;
  }));
}

function applyLang() {
  document.documentElement.lang = lang;
  el.langBtn.textContent = lang === 'ru' ? 'EN' : 'RU';

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    node.placeholder = t(node.dataset.i18nPlaceholder);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((node) => {
    node.setAttribute('aria-label', t(node.dataset.i18nAriaLabel));
  });

  renderFeatures();
  renderInstall();

  if (chatHistory.length === 0) {
    chatHistory = [{ role: 'assistant', content: t('chat_welcome') }];
  } else if (chatHistory[0].role === 'assistant') {
    chatHistory[0].content = t('chat_welcome');
  }
  renderMessages();
}

// The words fade out, the language changes while they're hidden, and they fade
// back in (see .lang-switching in style.css).
const LANG_FADE_MS = 150;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let langTimer;

function showLang() {
  // Text lengths differ between languages: keep the section being read in place.
  const current = [...document.querySelectorAll('main > section')]
    .findLast((section) => section.getBoundingClientRect().top <= 100);
  const top = current?.getBoundingClientRect().top;
  const from = el.navbar.offsetWidth;
  el.navbar.getAnimations().forEach((animation) => animation.cancel());

  applyLang();

  // Measuring also styles the new text while it's still hidden, so it can fade in.
  const to = el.navbar.offsetWidth;
  if (current) window.scrollBy({ top: current.getBoundingClientRect().top - top, behavior: 'instant' });
  document.body.classList.remove('lang-switching');
  if (from !== to && !reduceMotion.matches) {
    el.navbar.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: 300, easing: 'ease' });
  }
}

el.langBtn.addEventListener('click', () => {
  lang = lang === 'ru' ? 'en' : 'ru';
  try { localStorage.setItem('lang', lang); } catch { /* not remembered, still switched */ }
  clearTimeout(langTimer);
  if (reduceMotion.matches) {
    showLang();
    return;
  }
  document.body.classList.add('lang-switching');
  langTimer = setTimeout(showLang, LANG_FADE_MS);
});

// -----------------------------------------------------------------
// Chat: copy buttons of code blocks (rendering lives in markdown.js)
// -----------------------------------------------------------------
// Event delegation — works for all messages, current and future.
el.chatMessages.addEventListener('click', (event) => {
  const btn = event.target.closest('.copy-btn');
  const code = btn?.closest('.code-block')?.querySelector('code');
  if (!code) return;

  // Without clipboard access, select the code so it can be copied by hand.
  const selectCode = () => window.getSelection().selectAllChildren(code);
  if (!navigator.clipboard) {
    selectCode();
    return;
  }
  navigator.clipboard.writeText(code.textContent).then(() => {
    btn.innerHTML = window.ICONS?.check ?? '✓';
    setTimeout(() => { btn.innerHTML = window.ICONS?.copy ?? '⧉'; }, 1500);
  }, selectCode);
});

// -----------------------------------------------------------------
// Chat: rendering messages
// -----------------------------------------------------------------
function appendMessage(message, animate) {
  const isUser = message.role === 'user';
  const row = document.createElement('div');
  row.className = `msg-row ${isUser ? 'user' : 'assistant'}${animate ? ' msg-new' : ''}`;
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.append(window.renderMarkdown(message.content, t('copy_code')));
  row.appendChild(bubble);
  el.chatMessages.appendChild(row);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function renderMessages() {
  const container = el.chatMessages;
  container.innerHTML = '';

  chatHistory.forEach((message, i) => {
    const isLatestReply = i === chatHistory.length - 1 && message.role === 'assistant' && chatHistory.length > 1;
    appendMessage(message, isLatestReply);
  });
  // A language switch re-renders while an answer is still on its way.
  if (isSending) showTypingIndicator();
  renderSuggestions();
}

function showTypingIndicator() {
  const row = document.createElement('div');
  row.className = 'msg-row assistant msg-new';
  row.id = 'typingIndicator';
  row.innerHTML = `
    <div class="typing-bubble">
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
    </div>`;
  el.chatMessages.appendChild(row);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function hideTypingIndicator() {
  document.getElementById('typingIndicator')?.remove();
}

// -----------------------------------------------------------------
// Chat: sending messages
// -----------------------------------------------------------------
function setSending(value) {
  isSending = value;
  el.sendBtn.disabled = value;
  el.chatInput.disabled = value;
}

async function sendMessage() {
  const text = el.chatInput.value.trim();
  if (!text) return;

  const question = { role: 'user', content: text };
  chatHistory.push(question);
  el.chatInput.value = '';
  appendMessage(question, false);
  showTypingIndicator();
  setSending(true);
  el.suggestions.hidden = true;

  // Failed exchanges stay on screen but are not sent to the model again.
  const messages = chatHistory
    .filter((m) => !m.failed)
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ role, content }) => ({ role, content }));
  let reply = '';
  let errorText = '';

  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000));
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), CHAT_TIMEOUT_MS);
    try {
      const response = await fetch(CHAT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, lang }),
        signal: abort.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) reply = data.reply || '';
      errorText = data.error || '';
      // Retry only when the service is busy. Other errors would repeat and
      // use up the rate limit.
      if (response.status !== 503) break;
    } catch (err) {
      console.error('Chat request failed:', err);
      if (abort.signal.aborted) {
        errorText = t('chat_timeout');
        break; // waiting again would only multiply the delay
      }
    } finally {
      clearTimeout(timer);
    }
  }

  hideTypingIndicator();
  setSending(false);
  if (reply) {
    const answer = { role: 'assistant', content: reply };
    chatHistory.push(answer);
    appendMessage(answer, true);
  } else {
    question.failed = true;
    chatHistory.push({ role: 'assistant', content: errorText || t('chat_error'), failed: true });
    renderMessages();
  }
  el.chatInput.focus();
}


el.chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});
el.sendBtn.addEventListener('click', sendMessage);
el.suggestions.addEventListener('click', (event) => {
  const button = event.target.closest('.suggestion');
  if (!button || isSending) return;
  el.chatInput.value = button.textContent;
  sendMessage();
});

// -----------------------------------------------------------------
// Init
// -----------------------------------------------------------------
applyLang();
