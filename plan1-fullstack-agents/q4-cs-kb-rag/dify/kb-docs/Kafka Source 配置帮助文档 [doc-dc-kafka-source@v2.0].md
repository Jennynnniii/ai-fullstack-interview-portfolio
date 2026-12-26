# Kafka Source 配置帮助文档 (v2.0)

生效日期：2026-03-01

## 1. 文档说明
本文档说明在星云数智平台 DataCloud 中配置 Kafka Source 的核心参数、使用前提与元数据字段，适用于实时数仓与日志接入场景。

## 2. 修订记录
2026-03-01 v2.0：新增起始位点策略与并发消费建议；保留向后兼容参数说明。

## 3. 使用前提
已开通星云数智平台 DataCloud 实时开发空间，且目标 Kafka 集群（版本 2.4 及以上）网络对同步资源组可达。

## 4. Source 核心配置
核心必选参数包括 topic（目标主题名）、bootstrap.servers（集群地址列表）、group.id（消费者组标识）与 scan.startup.mode（起始消费位点，可选 earliest-offset / latest-offset / group-offsets）。

## 5. 扩展与不可修改参数
扩展参数支持 properties.max.poll.records 控制单批拉取条数，默认 500；系统内置的 checkpoint.offset.commit 策略为不可修改配置，由 DataCloud 平台统一托管以保障 Exactly-Once 语义。
