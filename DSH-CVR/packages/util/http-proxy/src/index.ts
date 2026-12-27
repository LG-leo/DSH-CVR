/**
 * Applies the launch environment's proxy policy process-wide through the undici dispatcher. Callers with
 * custom transports or child processes can resolve the same policy explicitly.
 * @see [Writing a new outbound call](../README.md#writing-a-new-outbound-call)
 * @module @deepseek-ai/dsh-http-proxy
 */

export {
  clearedProxyEnv,
  createRouteDispatcher,
  getActiveProxyPolicy,
  installProxyFromEnvironment,
  installProxyPolicy,
  proxyEnvironmentForChild,
  proxyRouteFor,
  type DispatcherOptions,
  type ProxyRoute,
} from './install.ts'
export {
  DIRECT_POLICY,
  LOOPBACK_NO_PROXY,
  resolveChromiumProxyArgs,
  resolveElectronProxyConfig,
  type ProxyPolicy,
} from './policy.ts'
