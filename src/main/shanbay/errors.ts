/** 登录信息缺失或过期（HTTP 401），需要用户重新登录 */
export class AuthExpiredError extends Error {
  constructor(message = '登录信息已过期，请重新登录') {
    super(message)
    this.name = 'AuthExpiredError'
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** 服务端还在准备这本书/今天的数据（HTTP 412），稍等几秒再请求通常就好了 */
export class NotReadyError extends ApiError {
  constructor(message: string) {
    super(412, message)
    this.name = 'NotReadyError'
  }
}

/** 密文解不开，多半是扇贝改了加密方式 */
export class DecodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DecodeError'
  }
}
