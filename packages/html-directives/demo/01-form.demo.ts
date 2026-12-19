import { defineDemo } from '@trunkjs/demo-viewer';
import '@trunkjs/form';
import '../src/index';
import '../transitions.css';

export default defineDemo({
  iframe: true,
  title: 'Conditional form fields',
  description: 'Show retains input state; if recreates it. Bind updates classes and attributes.',
  html: `
    <tj-html-directives debug>
      <tj-form style="display:grid; gap:12px; max-width:32rem">
        <label>Insurance
          <select name="insurance">
            <option value="public">Public</option>
            <option value="private">Private</option>
          </select>
        </label>
        <label x-show="field('insurance') === 'private'" x-transition="slide">
          Tariff
          <input name="tariff" x-bind:required="field('insurance') === 'private'"
            x-bind:disabled="field('insurance') !== 'private'">
        </label>
        <p x-text="field('tariff') || 'No tariff'"></p>
        <label><input name="extra" type="checkbox"> Create extra section</label>
        <template x-if="field('extra')" x-transition>
          <label>New value <input name="extraValue"></label>
        </template>
        <button type="submit" x-bind="{disabled: field('insurance') === 'private' && !field('tariff')}">
          Submit
        </button>
      </tj-form>
    </tj-html-directives>
  `,
});
