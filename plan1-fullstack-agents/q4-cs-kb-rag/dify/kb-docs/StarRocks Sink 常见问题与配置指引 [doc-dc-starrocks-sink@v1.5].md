# StarRocks Sink 常见问题与配置指引 (v1.5)

生效日期：2026-03-10

## 1. 文档说明
本文档汇总星云数智平台 DataCloud 使用 StarRocks Sink 写入目标表时的配置参数与高频排障指引。

## 2. 修订记录
2026-03-10 v1.5：支持 sink.buffer-flush.max-rows 动态调优与 Stream Load 超时排查说明。

## 3. 使用前提
目标 StarRocks 集群版本需为 2.5 及以上，且已在平台数据源管理中登记具有目标库 INSERT/UPDATE 权限的账号。

## 4. Sink 可扩展配置
可扩展参数包括 sink.buffer-flush.max-rows（单批刷新行数，默认 64000）、sink.buffer-flush.interval-ms（刷新间隔，默认 10000ms）与 sink.max-retries（失败重试次数，默认 3 次）。

## 5. 不可扩展配置与常见问题
Stream Load 协议鉴权头与幂等 label 前缀属于不可扩展配置，由平台自动注入。如遇到导入频率过高报错 Too many versions，建议适当调大 sink.buffer-flush.interval-ms 至 30000ms 以降低小文件碎片。
