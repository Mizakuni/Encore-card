(() => {
  'use strict';
  const enhanced = new WeakMap();
  const all = new Set();

  function enhance(select) {
    if (!select || enhanced.has(select)) return enhanced.get(select);
    const wrapper = document.createElement('div');
    wrapper.className = 'encore-select';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'encore-select-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const label = document.createElement('span');
    label.className = 'encore-select-label';
    const chevron = document.createElement('span');
    chevron.className = 'encore-select-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '⌄';
    trigger.append(label, chevron);

    const menu = document.createElement('div');
    menu.className = 'encore-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;

    select.parentNode.insertBefore(wrapper, select);
    wrapper.append(select, trigger, menu);
    select.classList.add('encore-native-source');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    function close(focus=false) {
      wrapper.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
      if (focus) trigger.focus();
    }
    function updateLabel() {
      const selected = select.options[select.selectedIndex];
      label.textContent = selected?.textContent?.trim() || 'Select an option';
      trigger.disabled = select.disabled || select.options.length === 0;
      trigger.title = label.textContent;
    }
    function open() {
      if (trigger.disabled) return;
      renderOptions();
      wrapper.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      const selected = menu.querySelector('[aria-selected="true"]:not(:disabled)') || menu.querySelector('button:not(:disabled)');
      selected?.focus();
    }
    function renderOptions() {
      menu.replaceChildren();
      [...select.options].forEach((option, index) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'encore-select-option';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(option.value === select.value));
        item.disabled = option.disabled;
        item.textContent = option.textContent.trim();
        item.dataset.index = String(index);
        item.addEventListener('click', () => {
          if (option.disabled) return;
          select.selectedIndex = index;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          updateLabel();
          close(true);
        });
        menu.append(item);
      });
      updateLabel();
    }

    trigger.addEventListener('click', () => {
      if (menu.hidden) open();
      else close();
    });
    trigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
      }
    });
    menu.addEventListener('keydown', event => {
      const enabled = [...menu.querySelectorAll('button:not(:disabled)')];
      const current = enabled.indexOf(document.activeElement);
      let next = current;
      if (event.key === 'ArrowDown') next = Math.min(enabled.length - 1, current + 1);
      else if (event.key === 'ArrowUp') next = Math.max(0, current - 1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = enabled.length - 1;
      else if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
      else return;
      event.preventDefault();
      enabled[next]?.focus();
    });
    select.addEventListener('change', () => { updateLabel(); renderOptions(); });
    const observer = new MutationObserver(renderOptions);
    observer.observe(select, { childList: true, subtree: true, attributes: true, characterData: true });
    const instance = { render: renderOptions, close };
    enhanced.set(select, instance);
    all.add(instance);
    renderOptions();
    return instance;
  }

  document.addEventListener('click', event => {
    for (const instance of all) {
      if (!event.target.closest('.encore-select')) instance.close(false);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') for (const instance of all) instance.close(false);
  });

  const api = {
    init(root=document) { root.querySelectorAll('select').forEach(enhance); },
    refresh(select) { const instance = enhanced.get(select); if (instance) instance.render(); else enhance(select); }
  };
  window.ENCORESelects = api;
  api.init();
})();
