// 开源项目，未经作者同意，不得以抄袭/复制代码/修改源代码版权信息。
// Copyright @ 2018-present xiejiahe. All rights reserved.
// See https://github.com/liuzi6612/nav

import { Pipe, PipeTransform, SecurityContext } from '@angular/core'
import { DomSanitizer } from '@angular/platform-browser'

@Pipe({
  standalone: true,
  name: 'safeHtml',
})
export class SafeHtmlPipe implements PipeTransform {
  constructor(private sanitized: DomSanitizer) {}

  transform(value: string): any {
    // 安全修复：先过滤危险内容（script/事件处理器/javascript:链接等），再放行正常 HTML
    const clean = this.sanitized.sanitize(SecurityContext.HTML, value)
    return this.sanitized.bypassSecurityTrustHtml(clean ?? '')
  }
}
