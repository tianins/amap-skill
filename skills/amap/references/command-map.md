# 命令表

`bun --env-file=/dev/null "$AMAP_DIR/scripts/amap.ts" <命令> [参数]`。`$AMAP_DIR` 为 `SKILL.md` 所在目录的绝对路径。每个命令均支持 `--help` 和 `--format compact|raw`。Key 来自 `AMAP_MAPS_API_KEY` 或用户 `~/.config/amap/.env`，无需额外参数。

| 命令 | 必填 | 可选 |
| --- | --- | --- |
| `reverse-geocode` | `--location` | — |
| `geocode` | `--address` | `--city` |
| `ip-location` | `--ip`（IPv4） | — |
| `weather` | `--city` | `--extensions base/all`，默认 all |
| `bike-route-coords`、`walk-route-coords`、`drive-route-coords` | `--origin --destination` | — |
| `bike-route-address`、`walk-route-address`、`drive-route-address` | `--origin-address --destination-address` | `--origin-city --destination-city` |
| `transit-route-coords` | `--origin --destination --city --cityd` | 公交参数见下 |
| `transit-route-address` | `--origin-address --destination-address --origin-city --destination-city` | 公交参数见下 |
| `distance` | `--origins --destination` | `--type 0/1/3`（直线/驾车/步行，默认 1） |
| `poi-text` | `--keywords` | `--city --citylimit true/false`（默认 false） |
| `poi-around` | `--location` | `--radius`（正整数，默认 1000 米）、`--keywords` |
| `poi-detail` | `--id` | — |

## 路线

- 坐标为高德经度,纬度。地址模式也接受坐标；名称默认搜 POI，指定城市时限制在该城市。仅在当前搜索结果中唯一精确匹配名称才自动使用；否则最多列 5 项候选。`poi:` 强制按名称，`address:` 强制按结构化地址编码；以数字加「号」结尾的门牌（可带院、楼、室）自动按地址。地址编码有多项且无唯一精确匹配也须确认。
- 每次路线请求一个起点，终点为 1–5 项，用 `|` 分隔并整体引用，共用终点城市。先解析全部端点，再按顺序分别请求（不传途经点）。失败即停止，不输出半份结果；单终点返回一个对象，多终点为 `[{destination,result}, …]`。`distance` 则相反：多起点 `--origins '经度,纬度|经度,纬度'` 到单终点。
- 公交 `--strategy`：0 最快（服务默认）、1 经济、2 少换乘、3 少步行、5 不乘地铁。`--date YYYY-MM-DD` 和 `--time HH:mm` 为当地出发日期和 24 小时时间，未指定不传。起终城市同城也填两次，使用城市名或 citycode。
- `compact` 默认取前 3 个 `paths` 或 `transits`、前 5 个 POI 或地理编码结果。`distance`、`walking_distance` 单位米，`duration` 秒，公交 `cost`、道路 `tolls` 和驾车 `taxi_cost` 单位元。`rides` 按乘车顺序，同段 `buslines` 为可选线路；`transfers` 按乘车段数减一。驾车请求 `extensions=all`，出租车费用以返回值为准，不能当网约车报价。见[高德路径规划文档](https://lbs.amap.com/api/webservice/guide/api/direction)。
- `rides[].buslines[]` 保留线路原名 `name`、上车站 `departure_stop`、下车站 `arrival_stop` 及已返回的乘车耗时 `duration`（秒）。`direction` 取线路名中明确的「起点--终点」的终点，环线、缺失或歧义为 `null`。`next_stop` 取 `via_stops` 第一站；没有中间站且 `via_num` 明确为 0 时才用下车站，否则未知为 `null`。`via_num` 只数中间站，乘坐站数为有效的 `via_num` 加 1，缺失时不推算。
- `raw` 仅返回最终成功接口的完整 JSON（多终点保存在各自 `result`），不返回中间解析请求。失败时只写 stderr；不要把错误当作查询结果。

## 退出码

`0` 成功（可能为空）；`2` 参数或配置错误；`3` 网络、超时、HTTP 或 JSON 解析错误；`4` 高德业务失败或端点未确定；`5` 内部错误。
