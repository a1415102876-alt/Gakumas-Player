/**
 * AI 生成失败后的判断：哪些值得马上自动再试一次，哪些要等玩家处理。
 * 空回复、格式不对、被截断、网络或服务端 5xx 多半是偶发的，自动重试一次；
 * 没填设置、密钥不对、限流、超时、取消则直接交给玩家（重试按钮）。
 */
export function generationFailureKind(error) {
  const message = String(error?.message || error || '');
  if (/请先填写|API 地址|没有连上 SillyTavern|未选择偶像|提示词为空|消息不能为空|没有连接到 SillyTavern/.test(message)) return 'config';
  if (/HTTP 40[0134]\b/.test(message)) return 'config';
  if (/HTTP 429\b/.test(message)) return 'busy';
  if (/已取消|闲聊桥已关闭/.test(message)) return 'cancelled';
  if (/超时/.test(message)) return 'timeout';
  return 'transient';
}

/** attempt 是已经自动重试过的次数；只自动重试一次。 */
export function shouldAutoRetry(error, attempt = 0) {
  return Number(attempt) < 1 && generationFailureKind(error) === 'transient';
}

/** 给玩家看的一句话原因。 */
export function describeGenerationFailure(error) {
  const message = String(error?.message || error || '').replace(/\s+/g, ' ').trim() || '原因不明';
  const kind = generationFailureKind(error);
  const hint = kind === 'busy' ? '（请求太频繁，等一会儿再试）'
    : kind === 'timeout' ? '（模型太慢或代理没有响应）'
      : '';
  const short = message.length > 120 ? `${message.slice(0, 120)}…` : message;
  return `${short}${hint}`;
}
