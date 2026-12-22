(function () {
  'use strict';

  const api = window.openfriend;
  // The pet animation is the only character renderer. If it fails to load,
  // the stage stays empty rather than showing a substitute.
  const bubble = document.getElementById('bubble');
  const petChat = document.getElementById('pet-chat');
  const petInput = document.getElementById('pet-input');
  const bubbleText = document.getElementById('bubble-text');
  const bubbleMore = document.getElementById('bubble-more');
  const bubbleTimerEl = document.getElementById('bubble-timer');
  const petAnimation = document.getElementById('pet-animation');
  const toast = document.getElementById('toast');

  function enforceTransparentSurface() {
    const stage = document.getElementById('stage');
    for (const node of [document.documentElement, document.body, stage]) {
      if (!node) continue;
      node.style.backgroundColor = 'transparent';
      node.style.backgroundImage = 'none';
    }
  }

  enforceTransparentSurface();
  window.addEventListener('focus', enforceTransparentSurface);
  window.addEventListener('pageshow', enforceTransparentSurface);
  window.addEventListener('resize', enforceTransparentSurface);
  document.addEventListener('visibilitychange', enforceTransparentSurface);

  let state = null;
  let bubbleTimer = null;
  let toastTimer = null;
  let bubbleRevealTimer = null;
  let bubbleTyping = false;
  let streamBubble = false;
  let bubblePages = [];
  let bubblePageIndex = 0;
  let bubbleHideDuration = 0;
  let bubbleHideRemaining = 0;
  let bubbleHideDeadline = 0;
  let bubblePaused = false;
  let bubbleSourceText = '';
  let bubbleStreaming = false;
  let typeTimer = null;
  let typeTarget = '';
  let typeVisibleFloat = 0;
  let typeLastAt = 0;
  let typeStreaming = false;
  let typeActive = false;
  let typeDoneAt = 0;
  let typeHideDuration = 6000;
  let typeLastCount = -1;
  let typeRevealPending = true;
  let lastMessageId = null;
  let audioPageToken = 0;
  let audioSync = false;
  let currentTtsId = null;
  let dragStart = null;
  let suppressClick = false;
  let mouseInteractive = false;
  let lastPointer = null;
  let dragDepth = 0;
  let folderDropBusy = false;
  let gazeIdleTimer = null;
  let animationMode = false;
  let animationCurrent = '';
  let animationBusy = false;
  let animationEndHandler = null;

  const ttsPlayer = {
    audio: null,
    mediaSource: null,
    sourceBuffer: null,
    objectUrl: null,
    activeId: null,
    queue: [],
    chunks: [],
    ended: false,
    fallback: false,
    onEnded: null,

    start(id) {
      this.stop();
      this.activeId = id;
      this.queue = [];
      this.chunks = [];
      this.ended = false;
      this.fallback = false;
      const audio = new Audio();
      audio.autoplay = true;
      audio.preload = 'auto';
      audio.addEventListener('error', () => {
        if (this.activeId === id && !this.fallback && !this.ended) {
          this.fallback = true;
          this.playFallback();
        }
      });
      audio.addEventListener('ended', () => {
        if (this.activeId !== id) return;
        if (typeof this.onEnded === 'function') this.onEnded();
      });
      this.audio = audio;
      try {
        this.mediaSource = new MediaSource();
        this.objectUrl = URL.createObjectURL(this.mediaSource);
        audio.src = this.objectUrl;
        this.mediaSource.addEventListener('sourceopen', () => {
          if (!this.mediaSource || this.activeId !== id) return;
          try {
            this.sourceBuffer = this.mediaSource.addSourceBuffer('audio/mpeg');
            this.sourceBuffer.addEventListener('updateend', () => this.flush());
            this.flush();
            this.play();
          } catch {
            this.fallback = true;
            this.flush();
          }
        });
      } catch {
        this.fallback = true;
      }
    },

    play() {
      if (!this.audio) return;
      const promise = this.audio.play();
      if (promise?.catch) promise.catch(() => {});
    },

    chunk(chunk) {
      if (!this.activeId || !chunk) return;
      let bytes;
      if (chunk instanceof ArrayBuffer) bytes = new Uint8Array(chunk.slice(0));
      else if (ArrayBuffer.isView(chunk)) bytes = new Uint8Array(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength));
      else return;
      this.chunks.push(bytes);
      if (!this.fallback) {
        this.queue.push(bytes);
        this.flush();
      }
      if (this.fallback && this.ended) this.playFallback();
    },

    flush() {
      if (this.fallback) {
        if (this.ended) this.playFallback();
        return;
      }
      if (!this.mediaSource) return;
      if (this.sourceBuffer?.updating) return;
      if (this.queue.length && this.sourceBuffer) {
        const bytes = this.queue.shift();
        try {
          this.sourceBuffer.appendBuffer(bytes);
        } catch {
          this.fallback = true;
          this.playFallback();
        }
        return;
      }
      if (this.ended && this.queue.length === 0 && this.mediaSource.readyState === 'open') {
        try {
          this.mediaSource.endOfStream();
        } catch {
          // The stream is already closed.
        }
      }
    },

    playFallback() {
      if (!this.ended || !this.chunks.length || !this.audio) return;
      const blob = new Blob(this.chunks, { type: 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      this.audio.src = url;
      this.objectUrl = url;
      this.play();
    },

    end() {
      this.ended = true;
      this.flush();
    },

    stop() {
      if (this.audio) {
        try {
          this.audio.pause();
          this.audio.removeAttribute('src');
          this.audio.load();
        } catch {
          // ignore
        }
      }
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      this.audio = null;
      this.mediaSource = null;
      this.sourceBuffer = null;
      this.objectUrl = null;
      this.activeId = null;
      this.queue = [];
      this.chunks = [];
      this.ended = false;
      this.fallback = false;
    }
  };

  ttsPlayer.onEnded = () => handleAudioPageEnd();

  function showToast(text) {
    if (!text) return;
    // Keep transient notices out of the character window. Operational state
    // such as typing dots and tool activity still has its dedicated display.
    console.debug('[openfriend]', text);
  }

  function bubbleDefaultDuration(value) {
    // Enough time to read, but not a permanent poster. Long replies earn a
    // little more dwell; short replies should clear quickly.
    return Math.min(9000, 3800 + String(value || '').length * 46);
  }

  function clearBubblePagination() {
    bubblePages = [];
    bubblePageIndex = 0;
    bubble.classList.remove('has-more');
    if (bubbleMore) bubbleMore.hidden = true;
  }

  function bubbleHasMore() {
    return bubblePageIndex < bubblePages.length - 1;
  }

  function renderBubblePage() {
    bubbleText.textContent = bubblePages[bubblePageIndex] || '';
    bubbleText.scrollTop = 0;
    bubble.scrollTop = 0;
    const more = bubbleHasMore();
    bubble.classList.toggle('has-more', more);
    if (bubbleMore) bubbleMore.hidden = !more;
  }

  function stopBubbleCountdown() {
    if (bubbleTimerEl) {
      bubbleTimerEl.style.animation = 'none';
      bubbleTimerEl.style.opacity = '0';
    }
    bubble.classList.remove('countdown');
  }

  function startBubbleCountdown(duration) {
    if (bubbleTimerEl) {
      bubbleTimerEl.style.animation = 'none';
      bubbleTimerEl.style.opacity = '';
      void bubbleTimerEl.offsetWidth;
      bubble.style.setProperty('--bubble-hide-ms', `${Math.max(0, duration)}ms`);
      bubbleTimerEl.style.animation = '';
    }
    bubble.classList.add('countdown');
  }

  function hideBubbleNow() {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
    bubbleHideRemaining = 0;
    bubblePaused = false;
    bubble.classList.remove('visible', 'paused');
    stopBubbleCountdown();
    clearBubblePagination();
    refreshMouseMode();
  }

  function scheduleBubbleHide(duration) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
    bubbleHideRemaining = Number(duration) || 0;
    if (!bubbleHideRemaining || typeActive) {
      stopBubbleCountdown();
      return;
    }
    bubbleHideDeadline = Date.now() + bubbleHideRemaining;
    if (bubblePaused) {
      startBubbleCountdown(bubbleHideRemaining);
      bubble.classList.add('paused');
      return;
    }
    startBubbleCountdown(bubbleHideRemaining);
    bubbleTimer = setTimeout(hideBubbleNow, bubbleHideRemaining);
  }

  function pauseBubbleHide() {
    if (!bubble.classList.contains('visible')) return;
    if (bubbleTimer) {
      bubbleHideRemaining = Math.max(0, bubbleHideDeadline - Date.now());
      clearTimeout(bubbleTimer);
      bubbleTimer = null;
    }
    if (bubbleHideRemaining > 0) {
      bubblePaused = true;
      bubble.classList.add('paused');
    }
  }

  function resumeBubbleHide() {
    if (!bubblePaused) return;
    bubblePaused = false;
    bubble.classList.remove('paused');
    if (bubbleTimer) return;
    if (bubbleHideRemaining > 0) scheduleBubbleHide(bubbleHideRemaining);
  }

  function createBubbleMeasure() {
    const style = getComputedStyle(bubble);
    // Measure against the widest allowed bubble, not against the current
    // (possibly short) dynamic width. The actual bubble is fit-content, but
    // any page with wrapped lines naturally uses the full width.
    const stageWidth = bubble.parentElement?.clientWidth || window.innerWidth;
    const maxOuterWidth = Math.max(120, stageWidth - 36);
    const contentWidth = Math.max(
      40,
      maxOuterWidth
        - (parseFloat(style.paddingLeft) || 0)
        - (parseFloat(style.paddingRight) || 0)
        - (parseFloat(style.borderLeftWidth) || 0)
        - (parseFloat(style.borderRightWidth) || 0)
    );
    const measure = document.createElement('div');
    measure.setAttribute('aria-hidden', 'true');
    Object.assign(measure.style, {
      position: 'fixed',
      left: '-10000px',
      top: '0',
      width: `${contentWidth}px`,
      height: 'auto',
      maxHeight: 'none',
      padding: '0',
      border: '0',
      margin: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      boxSizing: 'content-box',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      wordBreak: 'break-word',
      textAlign: style.textAlign,
      color: 'transparent',
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      textTransform: style.textTransform
    });
    document.body.appendChild(measure);
    return measure;
  }

  function bubblePageLimit() {
    const style = getComputedStyle(bubble);
    const maxHeight = parseFloat(style.maxHeight);
    const outer = Number.isFinite(maxHeight) ? maxHeight : Math.max(80, window.innerHeight - 572);
    const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const border = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    const fontSize = parseFloat(style.fontSize) || 14;
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.62;
    const available = outer - padding - border - 18;
    // 软限制约两行，硬限制三行：超过两行时继续到自然标点，最多三行。
    const hard = Math.max(lineHeight, Math.min(lineHeight * 3 + 1, available));
    const soft = Math.max(lineHeight, Math.min(lineHeight * 2 + 1, hard));
    const scan = Math.max(lineHeight, Math.min(lineHeight * 1.5 + 1, hard));
    return { soft, hard, scan };
  }

  function fitsBubbleHeight(measure, text, limit) {
    measure.textContent = text;
    return measure.scrollHeight <= limit;
  }

  function longestFitting(measure, source, start, limit) {
    let low = 1;
    let high = source.length - start;
    let best = 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      measure.textContent = source.slice(start, start + mid);
      if (measure.scrollHeight <= limit) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return best;
  }

  function paginateBubbleText(text) {
    const source = String(text || '');
    if (!source) return [];
    const measure = createBubbleMeasure();
    const { soft, hard, scan } = bubblePageLimit();
    const pages = [];
    let start = 0;
    try {
      while (start < source.length) {
        const rest = source.slice(start);
        if (fitsBubbleHeight(measure, rest, soft)) {
          const page = rest.trim();
          if (page) pages.push(page);
          break;
        }

        const hardBest = longestFitting(measure, source, start, hard);

        // 三行以内能放下就整段显示，不切在句子中间。
        if (hardBest >= rest.length) {
          const page = rest.trim();
          if (page) pages.push(page);
          break;
        }

        // 从一行半附近开始，向后找第一个自然标点；逗号也接受。
        let end = start + hardBest;
        const punctuation = '。！？；，、.!?;,：:';
        const scanBest = longestFitting(measure, source, start, scan);
        const scanFrom = start + Math.min(scanBest, Math.max(1, hardBest - 1));
        for (let i = scanFrom; i < start + hardBest; i += 1) {
          if (punctuation.includes(source[i])) {
            end = i + 1;
            break;
          }
        }

        if (end <= start) end = start + Math.max(1, hardBest);
        const page = source.slice(start, end).trim();
        if (page) pages.push(page);
        start = end;
        while (start < source.length && /\s/.test(source[start])) start += 1;
      }
    } finally {
      measure.remove();
    }
    return pages.length ? pages : [source];
  }

  function revealBubbleText() {
    bubble.classList.remove('text-reveal');
    // Force the animation to restart even for two consecutive first chunks.
    void bubble.offsetWidth;
    bubble.classList.add('text-reveal');
    clearTimeout(bubbleRevealTimer);
    bubbleRevealTimer = setTimeout(() => {
      bubble.classList.remove('text-reveal');
    }, 240);
  }

  function getTypeSpeed() {
    const raw = Number(state?.settings?.chat?.typeSpeed);
    return Math.max(5, Math.min(120, Number.isFinite(raw) && raw > 0 ? raw : 32));
  }

  function clearTypewriter() {
    if (typeTimer) clearInterval(typeTimer);
    typeTimer = null;
    typeTarget = '';
    typeVisibleFloat = 0;
    typeLastCount = -1;
    typeStreaming = false;
    typeActive = false;
    typeRevealPending = true;
  }

  function stopBubbleAudio() {
    audioPageToken += 1;
    audioSync = false;
    currentTtsId = null;
    try {
      ttsPlayer.stop();
    } catch {
      // ignore
    }
    try {
      const stopping = api?.stopSpeaking?.();
      if (stopping?.catch) stopping.catch(() => {});
    } catch {
      // ignore
    }
  }

  function speakBubblePage(text) {
    const value = String(text || '').trim();
    audioPageToken += 1;
    const token = audioPageToken;
    currentTtsId = null;
    if (!value || !api?.speak) {
      audioSync = false;
      return;
    }
    // 先按“这一段会有语音”处理；如果 TTS 关闭或配置缺失，
    // speak() 的返回值会马上把 audioSync 关掉。
    audioSync = true;
    let request;
    try {
      request = api.speak(value, token);
    } catch {
      audioSync = false;
      return;
    }
    Promise.resolve(request).then((result) => {
      if (token !== audioPageToken) return;
      if (result?.skipped || result?.ok === false) {
        audioSync = false;
        if (!bubbleHasMore() && !typeActive) scheduleBubbleHide(typeHideDuration);
      }
    }).catch(() => {
      if (token === audioPageToken) audioSync = false;
    });
  }

  function handleAudioPageEnd() {
    if (!audioSync) return;
    audioSync = false;
    // 语音已经读完这一页，但文字可能还没打完：
    // 先把当前页补全，再自动翻到下一页并开始它的语音。
    if (typeActive) finishTypewriter();
    if (bubbleHasMore()) advanceBubblePage();
    else scheduleBubbleHide(typeHideDuration);
  }

  function ensureTypeTimer() {
    if (typeTimer) return;
    typeLastAt = performance.now();
    typeTimer = setInterval(typewriterTick, 30);
  }

  function renderTypewriter() {
    if (!typeTarget) return;
    const count = typeActive
      ? Math.min(typeTarget.length, Math.max(0, Math.floor(typeVisibleFloat)))
      : typeTarget.length;
    if (count <= 0) {
      bubbleTyping = true;
      bubble.classList.add('typing');
      bubbleText.textContent = '';
      bubble.classList.remove('has-more');
      if (bubbleMore) bubbleMore.hidden = true;
      setTimeout(refreshMouseMode, 0);
      return;
    }

    bubbleTyping = false;
    bubble.classList.remove('typing');
    bubbleText.textContent = typeTarget.slice(0, count);
    bubbleText.scrollTop = 0;
    bubble.scrollTop = 0;
    bubble.classList.remove('has-more');
    if (bubbleMore) bubbleMore.hidden = true;
    if (typeRevealPending) {
      typeRevealPending = false;
      revealBubbleText();
    }
    setTimeout(refreshMouseMode, 0);
  }

  function finishTypewriter() {
    if (!typeActive) return;
    typeActive = false;
    typeStreaming = false;
    typeDoneAt = Date.now();
    typeVisibleFloat = typeTarget.length;
    typeLastCount = typeTarget.length;
    if (typeTimer) {
      clearInterval(typeTimer);
      typeTimer = null;
    }
    bubbleTyping = false;
    bubble.classList.remove('typing');
    bubbleText.textContent = typeTarget;
    bubbleText.scrollTop = 0;
    bubble.scrollTop = 0;
    if (bubbleHasMore()) {
      bubble.classList.add('has-more');
      if (bubbleMore) bubbleMore.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = null;
    } else {
      bubble.classList.remove('has-more');
      if (bubbleMore) bubbleMore.hidden = true;
      // 最后一页的语音可能比打字长，等语音结束再开始隐藏计时。
      if (audioSync) {
        clearTimeout(bubbleTimer);
        bubbleTimer = null;
      } else {
        scheduleBubbleHide(typeHideDuration);
      }
    }
    setTimeout(refreshMouseMode, 0);
  }

  function typewriterTick() {
    if (!typeActive || !typeTarget) return;
    const now = performance.now();
    const dt = Math.min(0.12, Math.max(0, (now - typeLastAt) / 1000));
    typeLastAt = now;
    typeVisibleFloat = Math.min(
      typeTarget.length,
      typeVisibleFloat + getTypeSpeed() * dt
    );
    let count = Math.floor(typeVisibleFloat);
    if (count > 0 && count < typeTarget.length) {
      const code = typeTarget.charCodeAt(count - 1);
      if (code >= 0xD800 && code <= 0xDBFF) count -= 1;
    }
    if (count !== typeLastCount) {
      typeLastCount = count;
      renderTypewriter();
    }
    if (typeVisibleFloat >= typeTarget.length && !typeStreaming) {
      finishTypewriter();
    }
  }

  function queueTypedMessage(text, options = {}) {
    const value = String(text || '').trim();
    if (!value) return;

    stopBubbleAudio();
    if (typeTimer) clearInterval(typeTimer);
    typeTimer = null;
    bubblePages = paginateBubbleText(value);
    bubblePageIndex = 0;
    typeTarget = bubblePages[0] || value;
    typeVisibleFloat = 0;
    typeLastCount = -1;
    typeStreaming = false;
    typeActive = true;
    typeDoneAt = 0;
    typeHideDuration = Number(options.duration) || bubbleDefaultDuration(value);
    typeRevealPending = true;
    bubbleTyping = true;
    bubbleSourceText = value;
    bubbleStreaming = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
    bubbleHideRemaining = 0;
    stopBubbleCountdown();
    bubble.classList.add('visible', 'typing');
    bubble.classList.remove('text-reveal', 'tool-activity', 'has-more');
    bubbleText.textContent = '';
    if (bubbleMore) bubbleMore.hidden = true;
    ensureTypeTimer();
    speakBubblePage(typeTarget);
    setTimeout(refreshMouseMode, 0);
  }

  function showBubble(text, options = {}) {
    // 新的流式回复开始时也要停掉上一轮语音；同一条流的后续 chunk 不重复停。
    if (!options.streaming || !bubbleStreaming) stopBubbleAudio();
    clearTypewriter();
    const value = String(text || '').trim();
    if (!value) return;
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
    bubbleHideRemaining = 0;
    stopBubbleCountdown();
    const previousSource = bubbleSourceText;
    const previousIndex = bubblePageIndex;
    const wasStreaming = bubbleStreaming;
    const wasTyping = bubbleTyping;
    const isActivity = Boolean(options.activity);
    const continuesCurrentText = Boolean(previousSource)
      && (options.streaming || wasStreaming)
      && value.startsWith(previousSource);
    const startsFreshStream = Boolean(options.streaming)
      && !wasStreaming
      && (!previousSource || previousSource === '…');
    const followsTyping = previousSource === '…';
    bubbleTyping = Boolean(options.typing);
    bubbleStreaming = Boolean(options.streaming);
    bubbleSourceText = value;
    bubbleHideDuration = Number(options.duration) || bubbleDefaultDuration(value);
    bubble.classList.toggle('typing', bubbleTyping);
    bubble.classList.toggle('tool-activity', isActivity);
    bubble.classList.add('visible');
    clearBubblePagination();

    if (bubbleTyping) {
      // The animated three-dot indicator replaces the static ellipsis text.
      bubbleText.textContent = '';
      bubble.scrollTop = 0;
    } else {
      bubblePages = paginateBubbleText(value);
      bubblePageIndex = continuesCurrentText
        ? Math.min(previousIndex, bubblePages.length - 1)
        : 0;
      renderBubblePage();
      if (wasTyping || followsTyping || startsFreshStream) revealBubbleText();
      if (bubbleStreaming) {
        // Keep the cached text visible while the response is still arriving;
        // the user advances pages with the down arrow.
      } else if (bubblePages.length <= 1) {
        scheduleBubbleHide(bubbleHideDuration);
      }
    }
    setTimeout(refreshMouseMode, 0);
  }

  function advanceBubblePage() {
    if (typeActive) {
      finishTypewriter();
      return true;
    }
    if (!bubbleHasMore()) return false;
    stopBubbleAudio();
    bubblePageIndex += 1;
    typeTarget = bubblePages[bubblePageIndex] || '';
    if (!typeTarget) return false;
    typeVisibleFloat = 0;
    typeLastCount = -1;
    typeActive = true;
    typeStreaming = false;
    typeRevealPending = true;
    bubbleTyping = true;
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
    bubbleHideRemaining = 0;
    stopBubbleCountdown();
    bubble.classList.add('visible', 'typing');
    bubble.classList.remove('has-more');
    bubbleText.textContent = '';
    if (bubbleMore) bubbleMore.hidden = true;
    ensureTypeTimer();
    speakBubblePage(typeTarget);
    setTimeout(refreshMouseMode, 0);
    return true;
  }

  function hideBubbleIfTyping() {
    if (!bubbleTyping) return;
    bubbleTyping = false;
    bubble.classList.remove('typing');
    if (typeActive) return;
    scheduleBubbleHide(260);
  }

  const ANIMATION_BASE = '../../../assets/pet-animations/pc2005/';
  const ANIMATION_CLIPS = {
    idle: 'idle.webm',
    thinking: 'thinking.webm',
    working: 'working.webm',
    result: 'result.webm',
    error: 'error.webm',
    happy: 'happy.webm',
    click: 'click.webm',
    sleep: 'sleep.webm',
    wake: 'wake.webm'
  };

  function animationUrl(name) {
    return new URL(`${ANIMATION_BASE}${ANIMATION_CLIPS[name] || ANIMATION_CLIPS.idle}`, location.href).href;
  }

  function ensureAnimationVideo() {
    if (!petAnimation) return null;
    if (!petAnimation.dataset.ready) {
      petAnimation.dataset.ready = '1';
      petAnimation.addEventListener('error', () => {
        // The WebM alpha path is the primary renderer. If it fails, leave the
        // pet blank rather than showing a broken frame; switching back to
        console.warn('[openfriend] pet animation failed to load:', petAnimation.currentSrc || petAnimation.src);
      });
      petAnimation.addEventListener('ended', () => {
        if (!animationMode) return;
        animationBusy = false;
        playAnimation(state?.world?.activityId === 'sleeping' ? 'sleep' : 'idle', { force: true });
      });
    }
    return petAnimation;
  }

  function playAnimation(name, options = {}) {
    if (!animationMode) return;
    const video = ensureAnimationVideo();
    if (!video) return;
    const key = ANIMATION_CLIPS[name] ? name : 'idle';
    const once = options.once === true;
    if (!options.force && animationCurrent === key && video.loop === !once) return;
    animationCurrent = key;
    const url = animationUrl(key);
    if (video.src !== url) {
      video.src = url;
      try {
        video.load();
      } catch {
        // ignore
      }
    }
    video.loop = !once;
    video.classList.add('active');
    try {
      const playing = video.play();
      if (playing?.catch) playing.catch(() => {});
    } catch {
      // ignore
    }
  }

  function playAnimationFile(file, options = {}) {
    if (!animationMode) return;
    const safe = String(file || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!/^(library|clips)\/[^/]+\.webm$/i.test(safe) || safe.includes('..')) return;
    const video = ensureAnimationVideo();
    if (!video) return;
    animationCurrent = `file:${safe}`;
    const next = new URL(`${ANIMATION_BASE}${safe}`, location.href).href;
    if (video.src !== next) {
      video.src = next;
      try {
        video.load();
      } catch {
        // ignore
      }
    }
    video.loop = options.once !== true;
    video.classList.add('active');
    try {
      const playing = video.play();
      if (playing?.catch) playing.catch(() => {});
    } catch {
      // ignore
    }
  }

  function applyAnimationRenderer(settings = {}) {
    const avatarWrap = document.getElementById('avatar-wrap');
    animationMode = true;
    if (avatarWrap) avatarWrap.classList.add('animation-mode');
    ensureAnimationVideo();
    if (!animationCurrent) {
      animationBusy = false;
      playAnimation('idle', { force: true });
    }
    const activity = state?.world?.activityId;
    if (!animationBusy && activity === 'sleeping') playAnimation('sleep');
    if (!animationBusy && activity !== 'sleeping' && (animationCurrent === 'sleep' || animationCurrent === 'wake')) {
      playAnimation('idle');
    }
  }

  function updateBubbleAnchor(scale) {
    const value = Math.max(0.6, Math.min(1.2, Number(scale) || 1));
    const avatar = document.getElementById('avatar-wrap');
    if (avatar) avatar.style.height = `${488 * value}px`;
    // The character's visible head starts ~452px above the avatar bottom at
    // 100%. Keep the bubble ~14px above that point so it stays close at small
    // scales and does not crop the head or collide with the bubble at 120%.
    bubble.style.bottom = `${76 + 452 * value}px`;
  }

  function applyState(next) {
    if (!next) return;
    state = next;
    updateBubbleAnchor(next.settings?.live2d?.scale);
    applyAnimationRenderer(next.settings?.live2d);
  }

  function openPanel() {
    hideComposer();
    if (api) api.openPanel();
  }

  function showComposer(x, y) {
    if (!petChat || !petInput) return;
    const hasPosition = Number.isFinite(x) && Number.isFinite(y);
    const width = Math.min(180, Math.max(160, window.innerWidth - 16));
    petChat.style.width = `${width}px`;
    petChat.style.right = 'auto';
    petChat.style.bottom = 'auto';
    if (hasPosition) {
      petChat.style.left = `${Math.max(8, Math.min(x, window.innerWidth - 8))}px`;
      petChat.style.top = `${Math.max(8, Math.min(y, window.innerHeight - 8))}px`;
    } else {
      petChat.style.left = '18px';
      petChat.style.top = `${Math.max(8, window.innerHeight - 50)}px`;
    }
    petChat.classList.add('visible');
    setMouseInteractive(true);

    const focusInput = () => {
      if (!petChat.classList.contains('visible')) return;
      try {
        petInput.focus({ preventScroll: true });
      } catch {
        petInput.focus();
      }
    };

    requestAnimationFrame(() => {
      const rect = petChat.getBoundingClientRect();
      if (hasPosition) {
        let left = x;
        let top = y;
        if (left + rect.width > window.innerWidth - 8) {
          left = window.innerWidth - rect.width - 8;
        }
        if (top + rect.height > window.innerHeight - 8) {
          top -= rect.height;
        }
        petChat.style.left = `${Math.max(8, left)}px`;
        petChat.style.top = `${Math.max(8, top)}px`;
      }
      window.focus();
      focusInput();
    });
    setTimeout(() => {
      if (!petChat.classList.contains('visible')) return;
      window.focus();
      focusInput();
    }, 70);
  }

  function hideComposer() {
    if (!petChat) return;
    petChat.classList.remove('visible');
    petInput?.blur();
    refreshMouseMode();
  }

  function pointInElement(x, y, element) {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function isAvatarHit(event) {
    if (animationMode) {
      if (!petAnimation) return false;
      const rect = petAnimation.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const x = Number(event.clientX);
      const y = Number(event.clientY);
      // The WebM has transparent side margins. Keep the hit target around the
      // visible character rather than the full 16:9 video rectangle.
      return x >= rect.left + rect.width * 0.17
        && x <= rect.left + rect.width * 0.83
        && y >= rect.top + rect.height * 0.06
        && y <= rect.top + rect.height * 0.98;
    }
    return false;
  }

  function setMouseInteractive(value) {
    const next = Boolean(value);
    if (next === mouseInteractive) return;
    mouseInteractive = next;
    api?.setPetMouseInteractive?.(next);
  }

  function resetGaze() {
    if (gazeIdleTimer) {
      clearTimeout(gazeIdleTimer);
      gazeIdleTimer = null;
    }
  }

  function scheduleGazeReset() {
    if (gazeIdleTimer) clearTimeout(gazeIdleTimer);
    gazeIdleTimer = setTimeout(resetGaze, 3200);
  }

  function updateMouseMode(event) {
    if (!event || !api) return;
    lastPointer = { x: event.clientX, y: event.clientY };
    if (dragStart) return;
    const overBubble = bubble.classList.contains('visible') &&
      pointInElement(event.clientX, event.clientY, bubble);
    const overComposer = petChat?.classList.contains('visible') &&
      pointInElement(event.clientX, event.clientY, petChat);
    const overModel = isAvatarHit(event);
    setMouseInteractive(overBubble || overComposer || overModel);
  }

  function refreshMouseMode() {
    if (lastPointer) updateMouseMode({ clientX: lastPointer.x, clientY: lastPointer.y });
  }

  function setupEvents() {
    if (!api) {
      showToast('OpenFriend 预加载脚本没有加载成功。', 8000);
      return;
    }

    api.on('state', applyState);

    api.on('message', (message) => {
      if (!message) return;
      if (message.role !== 'assistant') return;
      if (message.id && message.id === lastMessageId) return;
      lastMessageId = message.id;
      streamBubble = false;
      queueTypedMessage(message.text, { reset: true });
    });

    api.on('stream', (payload) => {
      if (!payload || payload.role !== 'assistant') return;
      if (payload.reset) {
        if (streamBubble) {
          streamBubble = false;
          clearTimeout(bubbleTimer);
          clearTypewriter();
          bubbleStreaming = false;
          bubbleSourceText = '';
          clearBubblePagination();
          hideBubbleNow();
        }
        return;
      }
      // The character bubble always types the completed message at the
      // configured speed. Stream deltas are only used to keep the request
      // alive; displaying them directly caused later replies to bypass the
      // typewriter after the first one.
      if (payload.done) {
        streamBubble = false;
        return;
      }
      streamBubble = true;
    });

    api.on('pet:play-animation', (payload) => {
      if (payload?.file) playAnimationFile(payload.file, { once: true });
    });

    api.on('tts', (payload) => {
      if (!payload) return;
      // 每一页请求都带自己的 token；上一页迟到的 start/stop/error
      // 不能影响新页。测试语音没有 token，仍按普通事件处理。
      if (payload.token != null && payload.token !== audioPageToken) return;
      if (payload.type === 'start') {
        currentTtsId = payload.id || null;
        ttsPlayer.start(payload.id);
      } else if (payload.type === 'chunk') {
        if (payload.id === ttsPlayer.activeId) ttsPlayer.chunk(payload.chunk);
      } else if (payload.type === 'end') {
        if (payload.id === ttsPlayer.activeId) ttsPlayer.end();
      } else if (payload.type === 'stop' || payload.type === 'error') {
        audioSync = false;
        currentTtsId = null;
        ttsPlayer.stop();
        if (!bubbleHasMore() && !typeActive) scheduleBubbleHide(typeHideDuration);
        // 语音失败时保留文字气泡，按普通文本模式继续。
        if (payload.type === 'error' && payload.error) {
          console.warn('[openfriend] TTS failed:', payload.error);
        }
      }
    });

    api.on('typing', (typing) => {
      if (typing) {
        showBubble('…', { typing: true });
        if (animationMode) {
          animationBusy = true;
          playAnimation('thinking');
        }
      } else {
        hideBubbleIfTyping();
        if (animationMode) {
          animationBusy = false;
          if (animationCurrent === 'thinking') {
            playAnimation(state?.world?.activityId === 'sleeping' ? 'sleep' : 'idle');
          }
        }
      }
    });

    api.on('tool-status', (payload) => {
      if (!payload?.text) return;
      showBubble(payload.text, { activity: true, duration: 5000 });
      if (animationMode) {
        if (payload.phase === 'start') {
          animationBusy = true;
          playAnimation('working');
        } else if (payload.phase === 'done') {
          animationBusy = false;
          playAnimation('result', { once: true });
        }
      }
    });

    api.on('notice', (notice) => {
      if (!notice?.text) return;
      showToast(notice.text, notice.level === 'error' ? 7000 : 4200);
    });

    api.on('app:click-through', (value) => {
      showToast(value ? '点击穿透已开启。按 Ctrl+Shift+O 关闭。' : '点击穿透已关闭。', 2600);
    });

    api.on('context-event', () => {});

  }

  function setDropTarget(active) {
    document.body.classList.toggle('drop-target', Boolean(active));
  }

  function filePathOf(file) {
    if (!file) return '';
    if (api?.getPathForFile) {
      try {
        const value = api.getPathForFile(file);
        if (value) return value;
      } catch {
        // fall through to the legacy path property
      }
    }
    return file.path || '';
  }

  async function handleFolderDrop(event) {
    event.preventDefault();
    dragDepth = 0;
    setDropTarget(false);
    refreshMouseMode();
    if (folderDropBusy) return;
    const file = event.dataTransfer?.files?.[0];
    if (!file) {
      showToast('没有收到文件夹', 4200);
      return;
    }
    const folderPath = filePathOf(file);
    if (!folderPath) {
      showToast('没有拿到文件夹路径', 5200);
      return;
    }
    folderDropBusy = true;
    hideComposer();
    showToast('正在看看这个文件夹…', 8000);
    try {
      const result = await api.inspectFolder(folderPath);
      if (result?.ok === false) showToast(result.error || '没有读到文件夹', 6200);
    } catch (error) {
      showToast(error.message || '没有读到文件夹', 6200);
    } finally {
      folderDropBusy = false;
      refreshMouseMode();
    }
  }

  function setupInteractions() {
    const character = document.getElementById('avatar-wrap');

    window.addEventListener('mousemove', updateMouseMode, { passive: true });
    window.addEventListener('dragenter', (event) => {
      event.preventDefault();
      dragDepth += 1;
      setMouseInteractive(true);
      setDropTarget(true);
    });
    window.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDropTarget(true);
    });
    window.addEventListener('dragleave', (event) => {
      event.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDropTarget(false);
    });
    window.addEventListener('drop', handleFolderDrop);
    window.addEventListener('mouseleave', (event) => {
      if (dragStart) return;
      if (!event.relatedTarget) {
        setMouseInteractive(false);
        resetGaze();
      }
    });
    if (character) {
      character.addEventListener('mousedown', (event) => {
        if (event.button !== 0) return;
        if (!isAvatarHit(event)) return;
        dragStart = { x: event.screenX, y: event.screenY };
        suppressClick = false;
        setMouseInteractive(true);
        if (api) api.startPetDrag?.();
      });
      character.addEventListener('click', (event) => {
        if (event.button !== 0 || !isAvatarHit(event)) return;
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        advanceBubblePage();
      });
      character.addEventListener('dblclick', (event) => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        if (!isAvatarHit(event)) return;
        openPanel();
      });
      character.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (!isAvatarHit(event)) return;
        event.stopPropagation();
        if (petChat?.classList.contains('visible')) {
          hideComposer();
          return;
        }
        showComposer(event.clientX, event.clientY);
      });
    }

    window.addEventListener('mousedown', (event) => {
      if (event.button === 2) return;
      if (!petChat?.classList.contains('visible')) return;
      if (petChat.contains(event.target)) return;
      hideComposer();
    }, true);

    window.addEventListener('mousemove', (event) => {
      if (!dragStart) return;
      if (Math.abs(event.screenX - dragStart.x) > 3 || Math.abs(event.screenY - dragStart.y) > 3) {
        suppressClick = true;
      }
    });
    window.addEventListener('mouseup', () => {
      if (!dragStart) return;
      if (api) api.endPetDrag?.();
      dragStart = null;
      refreshMouseMode();
    });
    window.addEventListener('blur', () => {
      if (dragStart) {
        if (api) api.endPetDrag?.();
        dragStart = null;
      }
      setMouseInteractive(false);
      resetGaze();
    });

    if (petChat && petInput) {
      petInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          petChat.requestSubmit();
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          hideComposer();
        }
      });
      petChat.addEventListener('submit', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const text = petInput.value.trim();
        if (!text || !api) return;
        petInput.value = '';
        hideComposer();
        try {
          const result = await api.send(text);
          if (result?.ok === false) showToast(result.error || '发送失败', 5200);
        } catch (error) {
          showToast(error.message || '发送失败', 5200);
        }
      });
    }

    bubble.addEventListener('mouseenter', pauseBubbleHide);
    bubble.addEventListener('mouseleave', resumeBubbleHide);
    bubble.addEventListener('click', () => {
      if (advanceBubblePage()) return;
      if (typeActive) return;
      openPanel();
    });
    bubble.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (advanceBubblePage()) return;
      if (!typeActive) openPanel();
    });

    document.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (petChat?.classList.contains('visible')) hideComposer();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) resetGaze();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (petChat?.classList.contains('visible')) hideComposer();
        else hideBubbleNow();
      }
    });
  }

  async function init() {
    setupEvents();
    setupInteractions();
    if (!api) return;
    api.setPetMouseInteractive?.(false);
    try {
      const initial = await api.getState();
      applyState(initial);
      const last = [...(initial?.messages || [])].reverse().find((m) => m.role === 'assistant');
      lastMessageId = last?.id || null;
    } catch (error) {
      showToast(`无法读取状态：${error.message}`, 6000);
    }
  }

  init();
})();
