interface StatusPayload {
  readonly dataDir: string;
  readonly dataAvailable: boolean;
  readonly psalmCount: number;
  readonly tuneCount: number;
}

async function loadStatus(): Promise<void> {
  const summaryEl = document.getElementById('status-summary');
  const pathEl = document.getElementById('status-path');
  if (!summaryEl || !pathEl) {
    return;
  }

  try {
    const resp = await fetch('/api/status');
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const status = (await resp.json()) as StatusPayload;
    const badge = document.createElement('span');
    if (status.dataAvailable) {
      badge.className = 'badge-pill badge-verified';
      badge.textContent = `${status.psalmCount} psalms · ${status.tuneCount} tunes`;
    } else {
      badge.className = 'badge-pill badge-warning';
      badge.textContent = `Unavailable (${status.psalmCount} psalms, ${status.tuneCount} tunes)`;
    }
    summaryEl.textContent = ' ';
    summaryEl.appendChild(badge);
    pathEl.textContent = status.dataDir;
  } catch (err) {
    const badge = document.createElement('span');
    badge.className = 'badge-pill badge-danger';
    badge.textContent = `Error: ${err instanceof Error ? err.message : String(err)}`;
    summaryEl.textContent = ' ';
    summaryEl.appendChild(badge);
  }
}

void loadStatus();
