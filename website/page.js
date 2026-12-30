// Statistics: nothing is loaded from Google before the visitor agrees.
const consent = document.querySelector('.consent');
if (consent) {
  const {stream} = consent.dataset;
  const key = 'spdnote-statistics';
  // Other SPD project pages share this host: only the visitor cookie and this stream's own one are removed.
  const cookies = ['_ga', '_ga_' + stream.slice(2)];
  let running = false;
  const measure = () => {
    if (running) return;
    running = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted'
    });
    window.gtag('js', new Date());
    window.gtag('config', stream, {
      allow_google_signals: false, allow_ad_personalization_signals: false
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + stream;
    document.head.append(script);
  };
  // Withdrawing consent stops the measuring at once and removes this page's cookies.
  const stop = () => {
    window['ga-disable-' + stream] = true;
    for (const name of cookies) {
      for (const domain of ['', '; domain=' + location.hostname, '; domain=.' + location.hostname]) {
        document.cookie = name + '=; path=/; max-age=0' + domain;
      }
    }
  };
  let choice = null;
  try { choice = localStorage.getItem(key); } catch { /* without storage the question returns on the next page */ }
  if (choice === 'yes') measure();
  else if (choice !== 'no') consent.hidden = false;
  for (const button of consent.querySelectorAll('[data-consent]')) {
    button.addEventListener('click', () => {
      const answer = button.dataset.consent;
      consent.hidden = true;
      try { localStorage.setItem(key, answer); } catch { /* the answer then holds for this page only */ }
      if (answer === 'yes') {
        window['ga-disable-' + stream] = false;
        measure();
      } else stop();
    });
  }
  const again = document.querySelector('[data-consent-again]');
  again.hidden = false;
  again.addEventListener('click', () => {
    consent.hidden = false;
    consent.querySelector('button').focus();
  });
}

// Local-only Compose generator. No form value is stored or transmitted.
const generator = document.querySelector('[data-compose]');
if (generator) {
  const form = generator.querySelector('form');
  const result = generator.querySelector('.compose-result');
  const output = generator.querySelector('textarea');
  const status = generator.querySelector('[data-compose-status]');
  const copyButton = generator.querySelector('[data-compose-copy]');
  const downloadButton = generator.querySelector('[data-compose-download]');
  function update() {
    const isBind = form.elements.storage.value === 'bind';
    generator.querySelector('[data-compose-path]').hidden = !isBind;
    form.elements.path.disabled = !isBind;
    form.elements.path.required = isBind;
    generator.querySelector('[data-compose-warning]').hidden = form.elements.bind.value === '127.0.0.1';
    form.elements.baseUrl.placeholder = `http://localhost:${form.elements.port.value || 8080}`;
    for (const field of form.elements) { field.removeAttribute('aria-invalid'); field.setCustomValidity(''); }
    status.textContent = '';
    try {
      if (!form.checkValidity()) throw new Error([...form.elements].find(f=>!f.validity.valid)?.name || 'port');
      output.value = generateCompose({version:generator.dataset.version,...Object.fromEntries(new FormData(form)),path:form.elements.path.value});
      copyButton.disabled = downloadButton.disabled = false;
    } catch (error) {
      const field = form.elements.namedItem(error.message);
      if (field) { field.setAttribute('aria-invalid','true'); field.setCustomValidity(generator.dataset.invalid); }
      output.value = '';
      status.textContent = generator.dataset.invalid;
      copyButton.disabled = downloadButton.disabled = true;
    }
  }
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  form.addEventListener('submit',e=>e.preventDefault());
  copyButton.addEventListener('click',async()=>{
    try { await navigator.clipboard.writeText(output.value); status.textContent=generator.dataset.copied; }
    catch { output.focus();output.select();status.textContent=generator.dataset.copyFailed; }
  });
  downloadButton.addEventListener('click',()=>{
    const url=URL.createObjectURL(new Blob([output.value], {type:'application/yaml;charset=utf-8'}));
    const link=document.createElement('a'); link.href=url;link.download='compose.yaml';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  form.hidden=result.hidden=false;update();
}
