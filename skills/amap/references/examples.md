# 查询示例

`AMAP_DIR` 指向 `SKILL.md` 所在目录的绝对路径。以下是公开地标示例；实际查询替换成用户确认的位置和日期。

```sh
amap() { bun --env-file=/dev/null "$AMAP_DIR/scripts/amap.ts" "$@"; }
amap transit-route-address --help
```

## 名称不确定，先选地点

```sh
amap poi-text --keywords 人民公园 --city 上海 --citylimit true
amap walk-route-address --origin-address 'poi:人民公园' --destination-address 上海博物馆 \
  --origin-city 上海 --destination-city 上海
```

若路线命令提示 `Confirm origin` 或 `Confirm destination #N`，按名称、行政区、地址列候选。用户确认后把相应参数替换为候选的 `location`，另一端不变。不要自行选第一条，也不要把未确认名称改成地址强行绕过消歧。明确门牌可用：

```sh
amap walk-route-address --origin-address 'address:北京市东城区东长安街16号' \
  --destination-address 王府井地铁站 --origin-city 北京 --destination-city 北京
```

## 公交：按出发时刻、尽量少换乘

```sh
amap transit-route-address --origin-address 北京站 --destination-address 北京南站 \
  --origin-city 北京 --destination-city 北京 --strategy 2 --date 2030-05-01 --time 08:30
amap transit-route-coords --origin 116.427,39.904 --destination 116.379,39.865 \
  --city 北京 --cityd 北京 --strategy 3
```

逐段回答示例（以本次查询为准）：

1. 北京站上车，乘地铁 2 号线内环（环线，终点方向未知，下一站崇文门），到宣武门换乘。
2. 在宣武门乘地铁 4 号线大兴线，往天宫院方向（下一站菜市口），在北京南站下车。

## 出租车估算：同一起点分别到两个目的地

```sh
amap drive-route-address --origin-address 北京站 --destination-address '北京南站|北京西站' \
  --origin-city 北京 --destination-city 北京
```

这是两次独立规划，不是串联路线。各自读取 `result.taxi_cost`；没有返回即说明无法取得估算。

## 距离、地址和完整响应

```sh
amap distance --origins '116.427,39.904|116.322,39.895' --destination 116.379,39.865 --type 1
amap geocode --address 北京市东城区东长安街16号 --city 北京
amap reverse-geocode --location 116.427,39.904
amap poi-around --location 116.427,39.904 --keywords 咖啡 --radius 500 --format raw
```
