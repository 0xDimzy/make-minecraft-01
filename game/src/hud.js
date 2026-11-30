// The HUD: crystals collected, lives left, a gravity indicator (which way it pulls, and how much of
// the flip cooldown is left), a crosshair and the hotbar. All plain HTML over the canvas: no
// minimap, no canvas drawing of its own.


import { GRAVITY_FLIP } from './config.js';

export function createHud() {
  const crystals = document.getElementById('hud-crystals');
  const lives = document.getElementById('hud-lives');
  const gravityChip = document.getElementById('hud-gravity');
  const arrow = document.getElementById('hud-gravity-arrow');
  const gravity = document.getElementById('hud-gravity-value');
  const bar = document.getElementById('hud-gravity-bar');
  const slots = [...document.querySelectorAll('#hotbar .slot')];

  gravity.textContent = 'normal';
  const shown = { crystals: '', lives: '', direction: '', width: -1, gravity: '', slot: -1 };

  return {
    /** Paint the HUD from the player's state and the selected hotbar slot. */
    update(state, total, selected) {
      const count = `${state.crystals}/${total}`;
      if (count !== shown.crystals) {
        crystals.textContent = count;
        shown.crystals = count;
      }

      const health = String(state.lives);
      if (health !== shown.lives) {
        lives.textContent = health;
        shown.lives = health;
      }

      // The gravity chip: an arrow for the pull, a word for the state, and a bar that fills as the
      // flip cooldown recovers (full bar, ready to flip).
      const direction = state.flip ? 'flipped' : 'normal';
      if (direction !== shown.direction) {
        arrow.textContent = state.flip ? '▲' : '▼';
        arrow.className = `arrow ${direction}`;
        gravityChip.classList.toggle('flipped', state.flip);
        gravity.textContent = direction;
        shown.direction = direction;
        shown.gravity = direction;
      }
      const ready = state.cooldown <= 0;
      const width = ready ? 100 : Math.round((1 - state.cooldown / GRAVITY_FLIP.cooldown) * 100);
      if (width !== shown.width) {
        bar.style.width = `${width}%`;
        bar.classList.toggle('ready', ready);
        shown.width = width;
      }

      if (selected !== shown.slot) {
        slots.forEach((slot, i) => slot.classList.toggle('selected', i === selected));
        shown.slot = selected;
      }
    },
  };
}
