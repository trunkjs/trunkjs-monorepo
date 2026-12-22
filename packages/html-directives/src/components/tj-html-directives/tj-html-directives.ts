import { FormDataAccessor } from '@trunkjs/browser-utils';
import {
  connect, defineReactiveScope, disconnect, getRuntime,
  type ReactiveScopeDefinition, type ScopeBinding,
} from '@trunkjs/scope';
import { animate } from '../../lib/transition';

type BindingFunction = (...args: any[]) => unknown;
type State = Record<string, unknown>;
type Evaluator = (context: State) => unknown;
type Kind = 'for' | 'show' | 'if' | 'text' | 'bind';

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

export type DirectiveController = (directive: TjHtmlDirectives) => void;

export interface ScopeInspection {
  name: string | null;
  controller: TjHtmlDirectives;
  target: Element | null;
  status: string;
}

const locals = new WeakMap<Element, State>();

function rowContext(element: Element): State {
  const chain: State[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const local = locals.get(node);
    if (local) chain.unshift(local);
  }
  return Object.assign(Object.create(null), ...chain);
}

interface Binding {
  rows?: Map<unknown, Element>;
  keySource?: string | null;
  keyEvaluator?: Evaluator;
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

// Plain scripts can populate this object before the bundle loads.
const host = globalThis as typeof globalThis & {
  HTMLDirectives?: { controllers?: Record<string, DirectiveController> };
  TrunkJS?: { htmlDirectives?: typeof htmlDirectives };
};
const registrations: Record<string, DirectiveController> = Object.create(null);
const namedControllers = new Proxy(registrations, {
  set(registry, key, callback) {
    if (typeof key !== 'string' || !key.trim() || typeof callback !== 'function') {
      throw new TypeError('Expected a named HTML Directives controller function: ' + String(key));
    }
    if (registry[key] !== callback) {
      registry[key] = callback;
      queueMicrotask(() => refreshScopes('controller registered'));
    }
    return true;
  },
  deleteProperty(registry, key) {
    const removed = Reflect.deleteProperty(registry, key);
    if (removed) queueMicrotask(() => refreshScopes('controller removed'));
    return removed;
  },
});
Object.assign(namedControllers, host.HTMLDirectives?.controllers);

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
    if (name === 'x-for') return [[name, 'for']];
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
  binding.rows?.clear();
}

function dispose(element: Element, binding: Binding): void {
  binding.cancel?.();
  removeNodes(binding);
  for (const restore of binding.restore.values()) restore();
  applyClass(element, binding, null);
}

export class TjHtmlDirectives extends HTMLElement {
  static get observedAttributes(): string[] { return ['controller', 'target', 'disabled', 'editing']; }

  private root: Element | null = null;
  private observer?: MutationObserver;
  private readonly bindings = new Map<Element, Map<string, Binding>>();
  private readonly forms = new Set<Element>();
  private state: State = {};
  private queued = false;
  private pendingTrigger = 'initial';
  private scopeConnected = false;
  status = 'disconnected';
  private activeName = '';
  private initializer?: DirectiveController;
  private listeners?: AbortController;
  private readonly documentReady = () => this.schedule('document parsed');

  /** Resolve references only inside this instance's managed area. */
  get refs(): Record<string, HTMLElement> {
    const refs: Record<string, HTMLElement> = Object.create(null);
    this.root?.querySelectorAll<HTMLElement>('[x-ref]').forEach(element => {
      const key = element.getAttribute('x-ref')!.trim();
      if (!key || refs[key]) {
        const error = new Error('Empty or duplicate x-ref="' + key + '" in controller "' + this.activeName + '"');
        this.report('warn', error.message, element, 'x-ref', key, error);
        return;
      }
      refs[key] = element;
    });
    return refs;
  }

  reactive<T extends ReactiveScopeDefinition>(definition: T) {
    const state = defineReactiveScope(definition);
    this.data = state;
    return state;
  }

  /** Listener lifetime follows the managed target, including controller replacement. */
  on(target: EventTarget, type: string, handler: EventListener): void {
    if (!this.listeners) throw new Error('Cannot listen for "' + type + '" without an active target');
    target.addEventListener(type, event => {
      try {
        handler.call(target, event);
      } catch (cause) {
        if (event.cancelable) event.preventDefault();
        this.report('warn', 'Controller "' + this.activeName + '" failed on "' + type + '": ' + String(cause),
          target, 'controller', this.activeName, cause);
      }
    }, { signal: this.listeners.signal });
  }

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
    if (this.ownerDocument.readyState === 'loading') {
      this.ownerDocument.addEventListener('DOMContentLoaded', this.documentReady, { once: true });
    }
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
    this.ownerDocument.removeEventListener('DOMContentLoaded', this.documentReady);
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

  private report(level: 'debug' | 'warn', message: string, ...args: unknown[]): void {
    const [element, directive, expression, cause] = args;
    const event = new CustomEvent('tj-directive-diagnostic', {
      bubbles: true, composed: true, cancelable: true,
      detail: { controller: this, level, message, element, directive, expression, cause },
    });
    if (this.dispatchEvent(event)) console[level]('[tj-html-directives]', message, ...args);
  }

  private log(message: string, ...args: unknown[]): void {
    if (globalDebug || this.hasAttribute('debug')) {
      this.report('debug', message, ...args);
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
    const name = target ? this.getAttribute('controller')?.trim() ?? '' : '';
    const init = name && this.ownerDocument.readyState !== 'loading' ? namedControllers[name] : undefined;
    if (target && this.root === target && this.activeName === name && this.initializer === init) return;

    if (this.status !== status || this.root !== target) {
      if (status !== 'active' && status !== 'disabled' && status !== 'disconnected' && status !== 'retargeting') {
        this.report('warn', status, this, 'target', this.getAttribute('target'));
      }
      this.log(status, target);
    }
    this.status = status;
    if (!target && !this.root) return;
    this.listeners?.abort();
    this.listeners = undefined;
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
    if (this.activeName) this.state = {};
    this.root = target;
    this.activeName = name;
    this.initializer = init;
    if (!target) return;
    if (name && !init) {
      this.status = 'waiting';
      this.log('Waiting for controller "' + name + '"', this, 'controller', name);
      return;
    }

    const listeners = this.listeners = new AbortController();
    if (init) {
      this.status = 'initializing';
      try {
        init(this);
      } catch (cause) {
        listeners.abort();
        this.listeners = undefined;
        this.disconnectScope();
        this.state = {};
        this.status = 'error';
        this.report('warn', 'Controller "' + name + '" failed to initialize: ' + String(cause),
          this, 'controller', name, cause);
        return;
      }
      if (listeners.signal.aborted) return;
      this.status = 'active';
    }
    target.addEventListener('input', this.onInput, true);
    target.addEventListener('change', this.onInput, true);
    this.connectScope();
  }

  private connectScope(): void {
    const runtime = getRuntime(this.state);
    if (!this.root || !runtime || this.scopeConnected || this.status !== 'active') return;
    try {
      connect(runtime, this.scopeBinding);
      this.scopeConnected = true;
    } catch {
      this.report('warn', 'Could not activate reactive data. Use a dedicated scope', this);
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
    if (!root || this.status !== 'active' || this.hasAttribute('disabled')) return;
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

  // Validate all keys before mutating the live tree. Reuse controls by identity.
  private repeat(element: Element, binding: Binding, context: State): unknown[] {
    if (!(element instanceof HTMLTemplateElement) || element.hasAttribute('x-if')) {
      throw new Error('x-for requires a template without x-if');
    }
    const source = element.content.firstElementChild;
    if (!source || element.content.childElementCount !== 1 || source instanceof HTMLTemplateElement) {
      throw new Error('Expected one non-template root element per row');
    }
    const match = /^\s*([a-zA-Z_$][\w$]*)\s+in\s+([\s\S]+)$/.exec(binding.expression);
    if (!match || reserved.has(match[1]) || match[1] === '$index') {
      throw new SyntaxError('Expected item in array with a non-reserved alias');
    }
    binding.evaluate ??= compile(match[2]);
    const items = binding.evaluate(context);
    if (!Array.isArray(items)) throw new TypeError('Expected an array');
    const key = element.getAttribute('x-key');
    if (key !== binding.keySource) {
      binding.keyEvaluator = key === null ? undefined : compile(key);
      binding.keySource = key;
    }
    const rows = new Map<unknown, Element>();
    const scopes = new Map<Element, State>();
    for (const [index, item] of items.entries()) {
      const local = { [match[1]]: item, $index: index };
      const id = binding.keyEvaluator ? binding.keyEvaluator(Object.assign(Object.create(context), local)) : index;
      if ((typeof id !== 'string' && !Number.isFinite(id)) || rows.has(id)) {
        throw new Error('Expected a unique string or numeric key at index ' + index);
      }
      const row = binding.rows?.get(id) ?? document.importNode(source, true);
      rows.set(id, row);
      scopes.set(row, local);
    }
    for (const [id, row] of binding.rows ?? []) if (!rows.has(id)) row.remove();
    let cursor: Element = element;
    for (const [row, local] of scopes) {
      locals.set(row, local);
      if (cursor.nextSibling !== row) cursor.after(row);
      cursor = row;
    }
    binding.rows = rows;
    binding.nodes = Array.from(rows.values());
    return items;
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
      const context = Object.assign(contextFor(element, root, this.state), rowContext(element));
      if (binding.kind !== 'for' && !(editing && visibility)) binding.evaluate ??= compile(binding.expression);
      const result = binding.kind === 'for' ? this.repeat(element, binding, context)
        : editing && visibility ? true : binding.evaluate?.(context);
      binding.result = result;
      if (visibility) this.applyVisibility(element, binding, Boolean(result), editing);
      else if (binding.kind === 'text') {
        if (!binding.restore.has('text')) {
          const original = Array.from(element.childNodes);
          binding.restore.set('text', () => element.replaceChildren(...original));
        }
        const text = result == null ? '' : String(result);
        if (element.textContent !== text) element.textContent = text;
      } else if (binding.kind === 'bind') {
        applyBind(element, binding, result);
      }
      binding.error = undefined;
      // Never log arbitrary expression results (which may contain form secrets).
      this.log('evaluated', element, binding.attribute, binding.expression,
        visibility ? Boolean(result) : typeof result);
    } catch (error) {
      const key = element.getAttribute('x-key');
      const message = binding.attribute + '="' + binding.expression + '"'
        + (binding.kind === 'for' && key !== null ? ' x-key="' + key + '"' : '')
        + ' on <' + element.localName + '>: ' + String(error);
      if (binding.error !== message) this.report('warn', message, element, binding.attribute, binding.expression, error);
      if (binding.kind === 'for') removeNodes(binding);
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
  controllers: namedControllers,
  inspect(element: Element): DirectiveInspection[] {
    return Array.from(controllers).flatMap(controller => controller.inspect(element));
  },
  list(): ScopeInspection[] {
    return Array.from(controllers, controller => ({
      name: controller.getAttribute('controller'), controller, target: controller.targetElement, status: controller.status,
    }));
  },
  debug(enabled: boolean): void { globalDebug = enabled; },
  refresh: refreshHtmlDirectives,
};

if (!customElements.get('tj-html-directives')) {
  customElements.define('tj-html-directives', TjHtmlDirectives);
}
export const HTMLDirectives = htmlDirectives;
host.HTMLDirectives = HTMLDirectives;
(host.TrunkJS ??= {}).htmlDirectives = HTMLDirectives;

declare global {
  interface Window {
    HTMLDirectives: typeof htmlDirectives;
  }
  interface HTMLElementTagNameMap {
    'tj-html-directives': TjHtmlDirectives;
  }
}
