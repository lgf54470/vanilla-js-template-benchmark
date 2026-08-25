/**
 * E2E：登录流程（对齐移植后的参考项目 DOM：.auth-* 登录卡片 + [data-slot="sidebar-wrapper"] 壳层）。
 *
 * 场景 1：错误密码 → 显示错误提示，仍在登录页；
 * 场景 2：正确密码（admin123）→ 进入工作台，出现侧边栏与仪表盘。
 */
export const name = '登录流程';

export async function run({ client, baseUrl }) {
  await client.navigate(`${baseUrl}/`);

  // 登录页应出现
  await client.waitFor(() =>
    client.evaluate(`!!document.querySelector('.auth-wrap')`),
  );
  console.log('  [login] step1: 登录页就绪');

  // 场景 1：错误密码
  await client.evaluate(`(() => {
    const input = document.querySelector('.auth-input');
    input.value = 'wrong-password';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await client.evaluate(`(() => {
    document.querySelector('.auth-submit').click();
  })()`);
  await client.waitFor(() =>
    client.evaluate(`(() => {
      const err = document.querySelector('.auth-error');
      return err && err.textContent.trim().length > 0;
    })()`),
  );
  console.log('  [login] step2: 错误密码提示出现');

  // 场景 2：正确密码 admin123
  await client.evaluate(`(() => {
    const input = document.querySelector('.auth-input');
    input.value = 'admin123';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.auth-submit').click();
  })()`);

  // 进入工作台：出现应用外壳
  await client.waitFor(() =>
    client.evaluate(`!!document.querySelector('[data-slot="sidebar-wrapper"]')`),
    15_000,
  );
  console.log('  [login] step3: 应用外壳出现');

  // 仪表盘渲染（参考项目 Dashboard：4 张统计卡 + 标签页 + 柱状图 canvas）
  await client.waitFor(() =>
    client.evaluate(`document.querySelectorAll('[data-slot="card"]').length >= 4`),
    10_000,
  );
  await client.waitFor(() =>
    client.evaluate(`document.querySelectorAll('[data-db-tab]').length === 4`),
    10_000,
  );
  console.log('  [login] step4: 仪表盘统计卡与标签页出现');

  // 侧边栏包含全部模块入口（父级菜单按钮）
  const sidebarLabels = await client.evaluate(`(() =>
    [...document.querySelectorAll('[data-slot="sidebar-menu-button"]')].map((el) => el.textContent.trim()).filter(Boolean)
  )()`);
  if (!sidebarLabels || sidebarLabels.length < 4) {
    throw new Error(`侧边栏模块数量异常: ${JSON.stringify(sidebarLabels)}`);
  }
}
