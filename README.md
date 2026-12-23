# amap-skill · 高德地图出行助手

用 [高德 Web 服务](https://lbs.amap.com/api/webservice/summary) 查询路线、公交换乘、距离、出租车费用估算、地点、天气与 IP 所在地。默认返回紧凑 JSON，不含路线折线、逐段导航或整份站点列表。保留上游 [16 个命令与退出码](skills/amap/references/command-map.md)，只在明确需要完整成功响应时加 `--format raw`。

## 安装

需要 [Bun](https://bun.sh/)（在 1.3.1 验证）和高德 **Web 服务** Key。无运行时第三方依赖，无需 MCP、手机或后台服务。

使用支持 Agent Skills 的安装器，全局安装：

```sh
npx skills add https://github.com/tianins/amap-skill --skill amap -g
```

或在仓库根目录独立复制（目标目录应尚不存在）：

```sh
mkdir -p "$HOME/.agents/skills"
cp -R skills/amap "$HOME/.agents/skills/"
```

其他客户端可选其用户级 skills 目录。只需完整的 `skills/amap/`，保留其中的 `LICENSE`。重新加载客户端后，按「从北京站坐地铁到北京南站多久，少换乘」这样的自然语言提问。

## 私密配置

在[高德开放平台](https://console.amap.com/dev/id)创建应用，添加服务平台为 **Web 服务** 的 Key。优先使用进程环境变量 `AMAP_MAPS_API_KEY`；否则读取当前用户 `~/.config/amap/.env` 中同名变量。私有文件用本地编辑器填写一行 `AMAP_MAPS_API_KEY=`，在等号后填入值，不用 `export`。不运行文件里的命令。

```sh
(umask 077; mkdir -p "$HOME/.config/amap" && touch "$HOME/.config/amap/.env")
chmod 600 "$HOME/.config/amap/.env"
```

不要把 Key 写进项目、命令行参数、聊天记录或日志。Bun 默认会从当前目录加载环境文件，**请始终保留 `--env-file=/dev/null`**（下例为 POSIX 环境）。仅在获得授权后发送位置、地址或 IP 至 `https://restapi.amap.com`；原始响应也可能包含敏感地点，按需使用。

## 使用

从任意目录指定已安装 Skill 的实际绝对路径；例如：

```sh
amap() { bun --env-file=/dev/null "$HOME/.agents/skills/amap/scripts/amap.ts" "$@"; }
amap --help
amap transit-route-address --origin-address 北京站 --destination-address 北京南站 \
  --origin-city 北京 --destination-city 北京 --strategy 2 --time 08:30
amap drive-route-address --origin-address 北京站 --destination-address '北京南站|北京西站' \
  --origin-city 北京 --destination-city 北京
```

- `|` 分隔 1–5 个独立终点，不是途经点；多终点按输入顺序返回 `[{destination,result}, …]`，`raw` 同样逐项保留原始成功响应。
- 名称只自动使用返回结果中唯一精确匹配的 POI。若查询 `人民公园` 时有多个候选，核对名称、区县和地址，请用户选定，再把选中项 `location` 原样用作 `--origin-address` 或 `--destination-address`。结构化地址可写 `address:北京市东城区东长安街16号`。见[示例](skills/amap/references/examples.md)。
- 公交、地铁按乘车段列出上下车站和换乘。每条备选线路保留原名，给出终点方向 `direction` 和下一站 `next_stop`，方便上车前核对。环线或终点不明确时方向为 `null`，不拿下车站代替终点。见[逐段回答示例](skills/amap/references/examples.md)。
- 路程单位米、耗时秒、费用元。驾车 `taxi_cost` 仅是出租车估算，**不是网约车报价**；缺失不估填。公交策略和出发时间仅用于规划，不承诺实际到达时间。

## 离线开发

```sh
bun --env-file=/dev/null run test
bun --env-file=/dev/null run amap:help
```

测试自动发现整个 `skills/amap/tests/`；使用合成数据、模拟网络和临时 HOME，无需 API Key。单独复制后也可在 Skill 目录运行 `bun test --env-file=/dev/null ./tests/`。

## 来源与许可

基于 [kaichen/amap-skill @ 6742ab64925f24a82612bfa62bbf72e97406c52a](https://github.com/kaichen/amap-skill/tree/6742ab64925f24a82612bfa62bbf72e97406c52a)，保留 Kai Chen 的 [MIT 许可证](LICENSE)。本分支调整输出与错误处理、用户配置、地点消歧、公交参数、出租车估算和批量路线，并更新文档与离线测试。高德 API 的权限、配额和使用条款另行适用。
