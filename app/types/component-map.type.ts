import type { AllowedComponentProps, Component, Raw, VaporComponent, VNodeProps } from 'vue'

/** The props a component declares (from `vue-component-type-helpers`) */
type VueComponentProps<T> = T extends new (...args: any) => { $props: infer P }
  ? NonNullable<P>
  : T extends (props: infer P, ...args: any) => any ? P : {}

/** What a component exposes through `defineExpose`, the type of its template ref (from `vue-component-type-helpers`) */
export type ComponentExposed<T> = T extends new (...args: any) => infer E
  ? E
  : T extends (props: any, ctx: any, expose: (exposed: infer E) => any, ...args: any) => any ? NonNullable<E> : {}

export type ComponentProps<C extends Component | VaporComponent> = {
  [K in keyof VueComponentProps<C> as K extends keyof VNodeProps | keyof AllowedComponentProps
    ? never : K]: VueComponentProps<C>[K]
}

export type IComponent<T extends Component | VaporComponent> = {
  component: Raw<T>
  props?: ComponentProps<T>
  icon: string
}
