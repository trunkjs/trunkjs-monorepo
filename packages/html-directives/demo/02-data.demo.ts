import { defineDemo } from '@trunkjs/demo-viewer';
import { defineReactiveScope } from '@trunkjs/scope';
import { registerBindingFunction, type TjHtmlDirectives } from '../src/index';
import '../transitions.css';

registerBindingFunction('demoPageTitle', () => 'Careers');

export default defineDemo({
  iframe: true,
  title: 'External target and reactive scope',
  render(root: HTMLElement) {
    root.innerHTML = `
      <tj-html-directives target="#directives-demo-content" debug></tj-html-directives>
      <div id="directives-demo-content">
        <button type="button" data-toggle>Toggle publication</button>
        <button type="button" data-edit>Toggle editing</button>
        <p x-show="published" x-transition="scale" x-bind:class="{published}">
          Visit <span x-text="demoPageTitle()"></span>
        </p>
        <template x-if="published"><p>Published page</p></template>
      </div>
    `;
    const controller = root.querySelector('tj-html-directives') as TjHtmlDirectives;
    const state = defineReactiveScope({ published: false });
    controller.data = state;
    root.querySelector('[data-toggle]')?.addEventListener('click', () => {
      state.published = !state.published;
    });
    root.querySelector('[data-edit]')?.addEventListener('click', () => {
      controller.toggleAttribute('editing');
    });
  },
});
