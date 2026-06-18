# rw-buildpay 工程项目进度与验收结算平台

`rw-buildpay` 是一个工程项目进度、验收和结算的全栈 Web 示例。它覆盖最小业务闭环：施工单位上报进度，完工后提交验收，监理或建设单位给出验收结论，验收通过后提交结算申请，财务确认结算。

## 目录结构

```text
rw-buildpay/
  frontend/          前端页面、样式和交互脚本
  backend/           Node.js 后端服务
    data/            本地 JSON 数据文件
  schema.sql         数据库建表和初始化脚本
  README.md          项目说明
```

## 启动方式

进入后端目录后启动服务：

```bash
cd D:\project\rw-buildpay\backend
npm start
```

默认访问地址：

```text
http://127.0.0.1:4317
```

如需换端口：

```bash
set PORT=4320
npm start
```

## 主要功能

- 项目台账：展示合同金额、已支付金额、当前阶段、进度和流程状态。
- 进度上报：施工单位填写进度百分比、当前阶段、进度说明和阻塞事项。
- 验收申请：项目进度达到 100% 后，可提交验收范围和验收资料。
- 验收处理：监理或建设单位可以选择验收通过或退回整改，并写入验收意见。
- 结算申请：验收通过后，施工单位提交申请金额、扣减金额和结算说明。
- 财务确认：结算专员确认结算，系统更新已支付金额和项目状态。
- 过程记录：所有关键动作都会写入事件记录，刷新页面后仍保留。

## 后端接口

- `GET /api/overview`：获取项目、用户和统计数据。
- `POST /api/projects/:id/progress`：提交进度上报。
- `POST /api/projects/:id/acceptance`：提交验收申请。
- `POST /api/projects/:id/acceptance-review`：提交验收结论。
- `POST /api/projects/:id/settlement`：提交结算申请。
- `POST /api/projects/:id/settlement-pay`：确认结算。

## 数据说明

当前示例使用 `backend/data/store.json` 做本地持久化，启动时如果文件不存在会自动写入种子数据。`schema.sql` 提供了关系型数据库版本的表结构、索引和初始化数据，可用于后续替换为 MySQL、PostgreSQL 或 SQLite。

接口验证时建议使用临时数据文件：

```bash
set BUILDPAY_DATA_FILE=D:\project\rw-buildpay\backend\data\test-store.json
npm start
```

## 注意事项

- 这是一个无需外部依赖的本地演示项目，后端只使用 Node.js 内置模块。
- 当前没有接入真实登录，前端通过右上角角色下拉模拟不同岗位操作。
- 金额、验收和结算规则按最小闭环实现，适合继续扩展审批流、附件、合同变更、材料签证和付款批次。
