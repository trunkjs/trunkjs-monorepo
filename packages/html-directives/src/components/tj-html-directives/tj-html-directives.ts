import { FormDataAccessor } from '@trunkjs/browser-utils';
import { connect, disconnect, getRuntime, type ScopeBinding } from '@trunkjs/scope';
import { animate } from '../../lib/transition';

type BindingFunction = (...args: any[]) => unknown;
type State = Record<string, unknown>;
type Evaluator = (context: State) => unknown;
type Kind = 'show' | 'if' | 'text' | 'bind';

export interface DirectiveInspection {
  element: Element;
  type: Kind;
  attribute: string;
  expression: string;
  result: unknown;
  timestamp?: number;
  trigger?: string;
  error?: string;
  hidden: boolean;
  mounted?: boolean;
}

export interface ScopeInspection {
  controller: TjHtmlDirectives;
  target: Element | null;
  status: string;
}

interface Binding {
  attribute: string;
  kind: Kind;
  expression: string;
  evaluate?: Evaluator;
  result?: unknown;
  timestamp?: number;
  trigger?: string;
  error?: string;
  initialized: boolean;
  visible?: boolean;
  cancel?: () => void;
  nodes?: Node[];
  restore: Map<string, () => void>;
  classes: Map<string, boolean>;
}

const functions = new Map<string, BindingFunction>();
const controllers = new Set<TjHtmlDirectives>();
const reserved = new Set(['value', 'field', 'previousField', '$data']);
let globalDebug = false;

// Revalidate all controllers in registration order. One owner per DOM area.
function refreshScopes(trigger: string): void {
  const claimed: Element[] = [];
  const plan = Array.from(controllers, controller => {
    const { target, status } = controller.resolveTarget();
    if (target && claimed.some(other => other.contains(target) || target.contains(other))) {
      return { controller, target: null, status: 'overlapping target' };
    }
    if (target) claimed.push(target);
    return { controller, target, status };
  });

  // Release all previous owners before activating any new owner. Otherwise
  // cleanup of an old scope could restore attributes written by the new scope.
  for (const { controller, target, status } of plan) {
    if (controller.targetElement && controller.targetElement !== target) {
      controller.setTarget(null, target ? 'retargeting' : status);
    }
  }
  for (const { controller, target, status } of plan) {
    controller.setTarget(target, status);
    if (target) controller.refresh(trigger);
  }
}

/** Register a synchronous, read-only helper available inside directive expressions. */
export function registerBindingFunction(name: string, fn: BindingFunction): () => void {
  if (!/^[$A-Z_a-z][$\w]*$/.test(name) || reserved.has(name) || typeof fn !== 'function') {
    throw new TypeError('Invalid or reserved HTML Directives helper: ' + name);
  }
  functions.set(name, fn);
  refreshHtmlDirectives();
  return () => {
    if (functions.get(name) === fn) {
      functions.delete(name);
      refreshHtmlDirectives();
    }
  };
}

/** Re-evaluate the active scopes after external data changes. */
export function refreshHtmlDirectives(): void {
  refreshScopes('external refresh');
}

function readValue(element: Element | null): unknown {
  if (element instanceof HTMLInputElement) {
    if (element.type === 'checkbox') return element.checked;
    if (element.type === 'radio') return element.checked ? element.value : undefined;
    if (element.type === 'file') return Array.from(element.files ?? []);
  }
  if (element instanceof HTMLSelectElement && element.multiple) {
    return Array.from(element.selectedOptions, option => option.value);
  }
  return element && 'value' in element ? element.value : undefined;
}

function formFor(element: Element): Element | null {
  return element.closest('tj-form, form');
}

function contextFor(element: Element, root: Element, data: State): State {
  const accessor = new FormDataAccessor(formFor(element) ?? root);
  return Object.assign(Object.create(null), data, Object.fromEntries(functions), {
    $data: data,
    value: (selector: string) => readValue(root.matches(selector) ? root : root.querySelector(selector)),
    field: (name: string) => {
      const values = accessor.data;
      return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : undefined;
    },
    previousField: () => accessor.entries.filter(({ element: control }) =>
      control !== element && !control.contains(element)
      && Boolean(control.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).at(-1)?.value,
  });
}

function compile(expression: string): Evaluator {
  // Trusted developer markup only. Not a sandbox; requires CSP unsafe-eval.
  return new Function('context', 'with(context) { return (' + expression + '\n); }') as Evaluator;
}

function directives(element: Element): Array<[string, Kind]> {
  return Array.from(element.attributes).flatMap(({ name }): Array<[string, Kind]> => {
    if (name === 'x-show') return [[name, 'show']];
    if (name === 'x-if') return [[name, 'if']];
    if (name === 'x-text') return [[name, 'text']];
    if (name === 'x-bind' || name.startsWith('x-bind:')) return [[name, 'bind']];
    return [];
  });
}

const booleanAttributes = new Set([
  'disabled', 'required', 'checked', 'selected', 'multiple', 'readonly', 'hidden',
  'open', 'autofocus', 'inert', 'novalidate', 'formnovalidate',
]);

function rememberAttribute(element: Element, binding: Binding, name: string): void {
  if (binding.restore.has(name)) return;
  const original = element.getAttribute(name);
  if (name === 'value' && 'value' in element) {
    const control = element as HTMLElement & { value: unknown };
    const value = control.value;
    binding.restore.set(name, () => { control.value = value; });
  } else {
    binding.restore.set(name, () => {
      if (original === null) element.removeAttribute(name);
      else element.setAttribute(name, original);
    });
  }
}

function applyClass(element: Element, binding: Binding, value: unknown): void {
  const desired = new Map<string, boolean>();
  if (typeof value === 'string') {
    for (const name of value.split(/\s+/).filter(Boolean)) desired.set(name, true);
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [names, enabled] of Object.entries(value)) {
      for (const name of names.split(/\s+/).filter(Boolean)) desired.set(name, Boolean(enabled));
    }
  }
  for (const [name, original] of binding.classes) {
    if (!desired.has(name)) {
      element.classList.toggle(name, original);
      binding.classes.delete(name);
    }
  }
  for (const [name, enabled] of desired) {
    if (!binding.classes.has(name)) binding.classes.set(name, element.classList.contains(name));
    element.classList.toggle(name, enabled);
  }
}

function applyAttribute(element: Element, binding: Binding, name: string, value: unknown): void {
  if (!/^[a-zA-Z_:][\w:.-]*$/.test(name) || name.startsWith('x-') || /^on/i.test(name)
      || name.startsWith('data-tj-transition')) {
    throw new Error('Unsupported binding target: ' + name);
  }
  if (name === 'hidden' && element.hasAttribute('x-show')) {
    throw new Error('x-show and x-bind:hidden cannot control the same element');
  }
  if (name === 'class') {
    applyClass(element, binding, value);
    return;
  }
  rememberAttribute(element, binding, name);
  if (name === 'value' && 'value' in element) {
    const control = element as HTMLElement & { value: unknown };
    const next = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      || element instanceof HTMLSelectElement ? String(value ?? '') : value;
    if (!Object.is(control.value, next)) control.value = next;
  } else if (booleanAttributes.has(name)) {
    if (element.hasAttribute(name) !== Boolean(value)) element.toggleAttribute(name, Boolean(value));
    if ((name === 'checked' || name === 'selected') && name in element) {
      const control = element as unknown as Record<string, unknown>;
      if (control[name] !== Boolean(value)) control[name] = Boolean(value);
    }
  } else if (value == null) {
    if (element.hasAttribute(name)) element.removeAttribute(name);
  } else {
    const next = String(value);
    if (element.getAttribute(name) !== next) element.setAttribute(name, next);
  }
}

function applyBind(element: Element, binding: Binding, value: unknown): void {
  if (binding.attribute !== 'x-bind') {
    applyAttribute(element, binding, binding.attribute.slice('x-bind:'.length), value);
    return;
  }
  if (value != null && (typeof value !== 'object' || Array.isArray(value))) {
    throw new TypeError('x-bind requires an attribute map');
  }
  const entries = Object.entries(value ?? {});
  const names = new Set(entries.map(([name]) => name));
  for (const [name, restore] of binding.restore) {
    if (!names.has(name)) {
      restore();
      binding.restore.delete(name);
    }
  }
  if (!names.has('class')) applyClass(element, binding, null);
  for (const [name, next] of entries) applyAttribute(element, binding, name, next);
}

function setHidden(element: HTMLElement, hidden: boolean, binding: Binding): void {
  if (!binding.restore.has('show')) {
    const originalHidden = element.hidden;
    const display = element.style.getPropertyValue('display');
    const priority = element.style.getPropertyPriority('display');
    const restoreDisplay = () => {
      if (display) element.style.setProperty('display', display, priority);
      else element.style.removeProperty('display');
    };
    binding.restore.set('display', restoreDisplay);
    binding.restore.set('show', () => { element.hidden = originalHidden; restoreDisplay(); });
  }
  if (element.hidden !== hidden) element.hidden = hidden;
  if (hidden) {
    if (element.style.getPropertyValue('display') !== 'none'
        || element.style.getPropertyPriority('display') !== 'important') {
      element.style.setProperty('display', 'none', 'important');
    }
  } else if (element.style.getPropertyValue('display') === 'none'
      && element.style.getPropertyPriority('display') === 'important') {
    binding.restore.get('display')?.();
  }
}

function removeNodes(binding: Binding): void {
  for (const node of binding.nodes ?? []) node.parentNode?.removeChild(node);
  binding.nodes = undefined;
}

function dispose(element: Element, binding: Binding): void {
  binding.cancel?.();
  removeNodes(binding);
  for (const restore of binding.restore.values()) restore();
  applyClass(element, binding, null);
}

export class TjHtmlDirectives extends HTMLElement {
  static get observedAttributes(): string[] { return ['target', 'disabled', 'editing']; }

  private root: Element | null = null;
  private observer?: MutationObserver;
  private readonly bindings = new Map<Element, Map<string, Binding>>();
  private readonly forms = new Set<Element>();
  private state: State = {};
  private queued = false;
  private pendingTrigger = 'initial';
  private scopeConnected = false;
  status = 'disconnected';

  private readonly scopeBinding: ScopeBinding = {
    changed: () => this.refresh('scope update'),
    diagnose: error => this.log('scope error', error.phase),
  };

  /** Assign plain data or a dedicated defineReactiveScope() instance. */
  get data(): State { return this.state; }
  set data(value: State) {
    this.disconnectScope();
    this.state = value;
    this.connectScope();
    this.refresh('data assignment');
  }

  get targetElement(): Element | null { return this.root; }

  connectedCallback(): void {
    controllers.add(this);
    // Target selectors can refer to siblings or elements inserted after connection.
    this.observer = new MutationObserver(records => {
      if (records.some(record => record.type === 'childList'
        || (record.attributeName !== null && !record.attributeName.startsWith('data-tj-transition')
          && !(record.attributeName === 'debug' && record.target instanceof TjHtmlDirectives)))) {
        this.schedule('DOM mutation');
      }
    });
    this.observer.observe(this.getRootNode(), { subtree: true, childList: true, attributes: true });
    this.schedule('connect');
    this.log('connect');
  }

  disconnectedCallback(): void {
    this.log('disconnect');
    this.observer?.disconnect();
    this.observer = undefined;
    controllers.delete(this);
    this.setTarget(null, 'disconnected');
    refreshScopes('scope disconnected');
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.schedule('controller attribute');
  }

  private schedule(trigger: string): void {
    this.pendingTrigger = trigger;
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (this.isConnected) refreshScopes(this.pendingTrigger);
    });
  }

  private log(message: string, ...args: unknown[]): void {
    if (globalDebug || this.hasAttribute('debug')) {
      console.debug('[tj-html-directives]', message, this, ...args);
    }
  }

  resolveTarget(): { target: Element | null; status: string } {
    if (this.hasAttribute('disabled')) return { target: null, status: 'disabled' };
    const selector = this.getAttribute('target');
    if (selector === null) return { target: this, status: 'active' };
    try {
      const targets = (this.getRootNode() as Document | ShadowRoot).querySelectorAll(selector);
      if (targets.length === 1) return { target: targets[0], status: 'active' };
      return { target: null, status: 'target must match exactly one element' };
    } catch {
      return { target: null, status: 'invalid target selector' };
    }
  }

  setTarget(target: Element | null, status: string): void {
    if (this.status !== status || this.root !== target) {
      if (status !== 'active' && status !== 'disabled' && status !== 'disconnected' && status !== 'retargeting') {
        console.warn('[tj-html-directives]', status, this.getAttribute('target'), this);
      }
      this.log(status, target);
    }
    this.status = status;
    if (this.root === target) return;
    this.root?.removeEventListener('input', this.onInput, true);
    this.root?.removeEventListener('change', this.onInput, true);
    for (const form of this.forms) {
      form.removeEventListener('update', this.onInput);
      form.removeEventListener('input', this.onInput);
      form.removeEventListener('change', this.onInput);
    }
    this.forms.clear();
    for (const [element, entries] of this.bindings) {
      for (const binding of entries.values()) dispose(element, binding);
    }
    this.bindings.clear();
    this.disconnectScope();
    this.root = target;
    target?.addEventListener('input', this.onInput, true);
    target?.addEventListener('change', this.onInput, true);
    this.connectScope();
  }

  private connectScope(): void {
    const runtime = getRuntime(this.state);
    if (!this.root || !runtime || this.scopeConnected) return;
    try {
      connect(runtime, this.scopeBinding);
      this.scopeConnected = true;
    } catch {
      console.warn('[tj-html-directives] Could not activate reactive data; use a dedicated scope', this);
    }
  }

  private disconnectScope(): void {
    const runtime = getRuntime(this.state);
    if (runtime && this.scopeConnected) disconnect(runtime, this.scopeBinding);
    this.scopeConnected = false;
  }

  private readonly onInput = (): void => this.schedule('form input/update');

  private syncForms(root: Element): void {
    const forms = new Set<Element>(Array.from(root.querySelectorAll('tj-form')));
    const parent = root.closest('tj-form, form');
    if (parent) forms.add(parent);
    for (const old of this.forms) {
      if (!forms.has(old)) {
        old.removeEventListener('update', this.onInput);
        old.removeEventListener('input', this.onInput);
        old.removeEventListener('change', this.onInput);
      }
    }
    for (const form of forms) {
      if (!this.forms.has(form)) {
        form.addEventListener('update', this.onInput);
        form.addEventListener('input', this.onInput);
        form.addEventListener('change', this.onInput);
      }
    }
    this.forms.clear();
    forms.forEach(form => this.forms.add(form));
  }

  /** Refresh this scope after programmatic data or control changes. */
  refresh(trigger = 'explicit refresh'): void {
    const root = this.root;
    if (!root || this.hasAttribute('disabled')) return;
    this.log('refresh', trigger);
    this.syncForms(root);
    for (const [element, entries] of this.bindings) {
      for (const [attribute, binding] of entries) {
        if (!root.contains(element) || element.getAttribute(attribute) !== binding.expression) {
          dispose(element, binding);
          entries.delete(attribute);
        }
      }
      if (!entries.size) this.bindings.delete(element);
    }

    // Snapshot the tree; cloned children also get scanned on the next mutation microtask.
    const elements = Array.from(root.querySelectorAll('*'));
    if (root !== this || this.hasAttribute('target')) elements.unshift(root);
    for (const element of elements) {
      if (!root.contains(element)) continue;
      for (const [attribute, kind] of directives(element)) {
        let entries = this.bindings.get(element);
        if (!entries) this.bindings.set(element, entries = new Map());
        let binding = entries.get(attribute);
        if (!binding) {
          binding = {
            attribute, kind, expression: element.getAttribute(attribute) ?? '',
            initialized: false, restore: new Map(), classes: new Map(),
          };
          entries.set(attribute, binding);
          this.log('discovered', element, attribute, binding.expression);
        }
        this.evaluate(element, binding, root, trigger);
      }
      for (const { name } of Array.from(element.attributes)) {
        if (name === 'x-hide' || name === 'x-value' || name === 'x-attr') {
          this.log('unsupported directive; use x-show, x-bind or x-text', element, name);
        }
      }
    }
  }

  private evaluate(element: Element, binding: Binding, root: Element, trigger: string): void {
    binding.timestamp = Date.now();
    binding.trigger = trigger;
    const visibility = binding.kind === 'show' || binding.kind === 'if';
    try {
      if (visibility && element.hasAttribute('x-show') && element.hasAttribute('x-if')) {
        throw new Error('Only one visibility directive per element is supported');
      }
      if (binding.kind === 'if' && !(element instanceof HTMLTemplateElement)) {
        throw new Error('x-if requires a template element');
      }
      const editing = this.hasAttribute('editing');
      if (!(editing && visibility)) binding.evaluate ??= compile(binding.expression);
      const result = editing && visibility ? true : binding.evaluate?.(contextFor(element, root, this.state));
      binding.result = result;
      binding.error = undefined;
      if (visibility) this.applyVisibility(element, binding, Boolean(result), editing);
      else if (binding.kind === 'text') {
        if (!binding.restore.has('text')) {
          const original = Array.from(element.childNodes);
          binding.restore.set('text', () => element.replaceChildren(...original));
        }
        const text = result == null ? '' : String(result);
        if (element.textContent !== text) element.textContent = text;
      } else {
        applyBind(element, binding, result);
      }
      // Never log arbitrary expression results (which may contain form secrets).
      this.log('evaluated', element, binding.attribute, binding.expression,
        visibility ? Boolean(result) : typeof result);
    } catch (error) {
      const message = error instanceof Error ? error.name : 'EvaluationError';
      if (binding.error !== message) {
        console.warn('[tj-html-directives] Evaluation failed', element, binding.attribute,
          binding.expression, message);
      }
      binding.error = message;
      binding.result = undefined;
      if (visibility && (binding.kind === 'if' ? element instanceof HTMLTemplateElement
        : element instanceof HTMLElement)) {
        this.applyVisibility(element, binding, false, true);
      }
    }
    binding.initialized = true;
  }

  private applyVisibility(element: Element, binding: Binding, visible: boolean, immediate: boolean): void {
    if (binding.visible === visible) return;
    binding.cancel?.();
    binding.visible = visible;
    const transition = binding.initialized && !immediate ? element.getAttribute('x-transition') : null;
    if (binding.kind === 'show') {
      if (!(element instanceof HTMLElement)) throw new Error('x-show requires an HTML element');
      if (visible) {
        setHidden(element, false, binding);
        binding.cancel = animate([element], 'enter', transition, () => {});
      } else {
        binding.cancel = animate([element], 'leave', transition, () => setHidden(element, true, binding));
      }
    } else if (element instanceof HTMLTemplateElement) {
      if (visible) {
        if (!binding.nodes) {
          const fragment = element.content.cloneNode(true) as DocumentFragment;
          binding.nodes = Array.from(fragment.childNodes);
          element.after(fragment);
        }
        binding.cancel = animate(binding.nodes.filter((node): node is Element => node instanceof Element),
          'enter', transition, () => {});
      } else {
        binding.cancel = animate((binding.nodes ?? []).filter((node): node is Element => node instanceof Element),
          'leave', transition, () => removeNodes(binding));
      }
    }
  }

  inspect(element: Element): DirectiveInspection[] {
    return Array.from(this.bindings.get(element)?.values() ?? [], binding => ({
      element, type: binding.kind, attribute: binding.attribute, expression: binding.expression,
      result: binding.result, timestamp: binding.timestamp, trigger: binding.trigger, error: binding.error,
      hidden: !!element.closest('[hidden]'), mounted: binding.kind === 'if' ? !!binding.nodes : undefined,
    }));
  }
}

/** DevTools: TrunkJS.htmlDirectives.inspect($0), list(), debug(true). */
export const htmlDirectives = {
  inspect(element: Element): DirectiveInspection[] {
    return Array.from(controllers).flatMap(controller => controller.inspect(element));
  },
  list(): ScopeInspection[] {
    return Array.from(controllers, controller => ({
      controller, target: controller.targetElement, status: controller.status,
    }));
  },
  debug(enabled: boolean): void { globalDebug = enabled; },
  refresh: refreshHtmlDirectives,
};

if (!customElements.get('tj-html-directives')) {
  customElements.define('tj-html-directives', TjHtmlDirectives);
}
const global = globalThis as typeof globalThis & { TrunkJS?: { htmlDirectives?: typeof htmlDirectives } };
(global.TrunkJS ??= {}).htmlDirectives = htmlDirectives;

declare global {
  interface HTMLElementTagNameMap {
    'tj-html-directives': TjHtmlDirectives;
  }
}
