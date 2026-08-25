/**
 * E2E：笔记与对话模块。
 *
 * 前置：先以 admin123 登录（复用登录页），随后：
 * 场景 1：新建笔记 → 列表出现 → 进入编辑器 → 保存修改 → 删除；
 * 场景 2：进入对话 → 新建会话 → 发送消息 → 出现 AI 占位回复。
 */
export const name = '笔记与对话流程';

async function login(client) {
  await client.waitFor(() => client.evaluate(`!!document.querySelector('.auth-wrap')`), 10_000);
  await client.evaluate(`(() => {
    const input = document.querySelector('.auth-input');
    input.value = 'admin123';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.auth-submit').click();
  })()`);
  await client.waitFor(() => client.evaluate(`!!document.querySelector('[data-slot="sidebar-wrapper"]')`), 15_000);
}

/** 打开某模块的子菜单并点击其默认子路由链接（新壳层中多子页模块渲染为可折叠父菜单）。 */
async function openSubmenuAndClick(client, moduleId, href) {
  await client.evaluate(`(() => {
    const toggle = document.querySelector('[data-submenu-toggle="${moduleId}"]');
    if (toggle) toggle.click();
  })()`);
  await client.waitFor(() => client.evaluate(`!!document.querySelector('a[data-link="${href}"]')`), 5_000);
  await client.evaluate(`(() => {
    const link = document.querySelector('a[data-link="${href}"]');
    link.click();
  })()`);
}

export async function run({ client, baseUrl }) {
  // 清除上个用例遗留的会话，保证用例彼此独立
  await client.evaluate(`localStorage.clear(); sessionStorage.clear()`);
  await client.navigate(`${baseUrl}/`);
  await login(client);

  // ---------- 笔记 ----------
  // 进入笔记列表
  await openSubmenuAndClick(client, 'notes', '/notes');
  await client.waitFor(() => client.evaluate(`!!document.querySelector('fb-notes-list-view')`), 10_000);
  console.log('  [notes-chat] notes 列表就绪');

  // 新建笔记
  await client.evaluate(`(() => {
    const btn = [...document.querySelectorAll('fb-notes-list-view button')].find((el) => el.textContent.includes('新建笔记'));
    btn.click();
  })()`);
  await client.waitFor(() => client.evaluate(`!!document.querySelector('#note-title')`), 10_000);
  console.log('  [notes-chat] 进入新建笔记');

  const title = `E2E 笔记 ${Date.now()}`;
  await client.evaluate(`(() => {
    const input = document.querySelector('#note-title');
    input.value = '${title}';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const ta = document.querySelector('#note-content');
    ta.value = '来自 E2E 测试的内容';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await client.evaluate(`(() => {
    const btn = [...document.querySelectorAll('fb-note-editor-view button')].find((el) => el.textContent.includes('保存'));
    btn.click();
  })()`);

  // 保存后进入新笔记的编辑器（详情态），标题回填在输入框
  await client.waitFor(() =>
    client.evaluate(`document.querySelector('#note-title')?.value === '${title}'`),
    10_000,
  );
  console.log('  [notes-chat] 新建笔记已保存并回填');

  // 修改标题并保存 → 编辑态保存后跳回列表
  await client.evaluate(`(() => {
    const input = document.querySelector('#note-title');
    input.value = '${title} 已编辑';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const btn = [...document.querySelectorAll('fb-note-editor-view button')].find((el) => el.textContent.includes('保存'));
    btn.click();
  })()`);
  await client.waitFor(() =>
    client.evaluate(`(() => {
      const item = [...document.querySelectorAll('.notes-list__item')].find((li) => li.textContent.includes('${title} 已编辑'));
      return !!item && !!item.querySelector('.notes-list__delete');
    })()`),
    10_000,
  );
  console.log('  [notes-chat] 编辑保存成功，列表出现');

  // 删除该笔记
  const deleteProbe = await client.evaluate(`(() => {
    const item = [...document.querySelectorAll('.notes-list__item')].find((li) => li.textContent.includes('${title} 已编辑'));
    if (!item) return 'NO ITEM';
    const del = item.querySelector('.notes-list__delete');
    if (!del) return 'NO DELETE BTN: ' + item.outerHTML.slice(0, 160);
    del.click();
    return 'OK';
  })()`);
  if (deleteProbe !== 'OK') {
    throw new Error(`删除按钮点击失败：${deleteProbe}`);
  }
  await client.waitFor(() => client.evaluate(`!!document.querySelector('.fb-confirm__actions button')`), 10_000);
  await client.evaluate(`(() => {
    const confirm = [...document.querySelectorAll('.fb-confirm__actions button')].find((el) => el.textContent.includes('删除'));
    confirm.click();
  })()`);
  await client.waitFor(() =>
    client.evaluate(`!document.body.textContent.includes('${title} 已编辑')`),
    10_000,
  );
  console.log('  [notes-chat] 笔记删除成功');

  // ---------- 对话 ----------
  await openSubmenuAndClick(client, 'chat', '/chat');
  await client.waitFor(() => client.evaluate(`!!document.querySelector('fb-chat-conversation-view')`), 10_000);
  console.log('  [notes-chat] 对话页就绪');

  const convTitle = `E2E 会话 ${Date.now()}`;
  await client.evaluate(`(() => {
    const input = document.querySelector('.chat-view__list-create .fb-input__control');
    input.value = '${convTitle}';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const btn = [...document.querySelectorAll('.chat-view__list-create button')].find((el) => el.textContent.includes('创建'));
    btn.click();
  })()`);
  await client.waitFor(() => client.evaluate(`document.body.textContent.includes('${convTitle}')`), 10_000);
  console.log('  [notes-chat] 会话创建成功');

  await client.evaluate(`(() => {
    const ta = document.querySelector('.chat-view__composer .fb-textarea__control');
    ta.value = '你好，模板';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const btn = [...document.querySelectorAll('.chat-view__composer button')].find((el) => el.textContent.includes('发送'));
    btn.click();
  })()`);
  await client.waitFor(() =>
    client.evaluate(`document.body.textContent.includes('你好，模板')`),
    10_000,
  );
  await client.waitFor(() =>
    client.evaluate(`document.querySelectorAll('.chat-msg').length >= 2`),
    10_000,
  );
  console.log('  [notes-chat] 消息往返完成');
}
