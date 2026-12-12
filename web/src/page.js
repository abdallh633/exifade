// Entry for the static pages (guides, the guides index, 404): styles, the theme toggle
// and, where a page has a slot for it, the example file anatomy.
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/anatomy.css';
import './styles/sections.css';
import './styles/prose.css';
import { createAnatomyComparison } from './ui/anatomyBar.js';
import { EXAMPLE_ANATOMY } from './ui/exampleAnatomy.js';
import { initThemeToggle } from './ui/theme.js';

initThemeToggle({
  button: /** @type {HTMLButtonElement} */ (document.querySelector('#theme-toggle')),
});

for (const slot of document.querySelectorAll('[data-example-anatomy]')) {
  slot.append(createAnatomyComparison({ doc: document, ...EXAMPLE_ANATOMY }));
}
