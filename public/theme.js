try { const t = JSON.parse(localStorage.getItem('theme')); if (t && t !== 'auto') document.documentElement.dataset.theme = t; } catch {}
