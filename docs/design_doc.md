基于目前讨论整理的 **Recipe PWA Local-first App Design Document**。目标是：

- 无后台服务
- PWA 形态
- 本地优先（Local-first）
- 用户完全拥有数据
- 通过自定义文件格式跨设备/跨用户传输
- 未来可迁移到原生 App

---

# Design Document: Recipe Local-first Application

## 1. Overview

### 1.1 Product Vision

一个个人菜谱管理应用，帮助用户：

- 创建和管理自己的菜谱
- 本地保存所有数据
- 离线使用
- 导出/导入菜谱
- 通过文件分享菜谱给其他用户

核心理念：

> Recipe is a portable data object, not a server resource.

菜谱不是存储在某个服务里的数据，而是用户自己的数字资产。

---

# 2. Design Goals

## Functional Goals

### Recipe Management

支持：

- 创建菜谱
- 编辑菜谱
- 删除菜谱
- 搜索
- 分类
- 标签
- 收藏

---

### Offline First

应用必须：

- 无网络可运行
- 数据保存在本地
- 不依赖账号系统

架构：

```
Browser
   |
   |
PWA
   |
   |
IndexedDB
```

---

### Data Portability

用户可以：

导出：

```
Recipe
    |
    |
.recipe file
```

导入：

```
.recipe file
    |
    |
Recipe Database
```

---

### Cross Device Sharing

支持：

```
Device A

Recipe
 |
Export
 |
.recipe file
 |
AirDrop / File Share / Cloud Drive
 |
Device B

Import
 |
Recipe
```

---

# 3. High Level Architecture

```
                 PWA Application

                       |
        +--------------+--------------+
        |                             |
   Domain Layer                 Infrastructure
        |                             |
        |                             |
 Recipe Model              IndexedDB Repository
        |
        |
 Export / Import Service
        |
        |
 .recipe File Format
```

---

# 4. Technology Stack

## Frontend

Recommended:

```
Vue 3
+
TypeScript
+
Vite
```

理由：

- 成熟
- 生命周期长
- PWA 支持好

---

## PWA Layer

```
vite-plugin-pwa
```

负责：

- manifest
- service worker
- offline cache

---

## Local Storage

```
IndexedDB
+
Dexie.js
```

原因：

原生 IndexedDB API：

- 复杂
- 不易维护

Dexie 提供：

- schema 管理
- query
- transaction

---

# 5. Domain Model

## 5.1 Core Entity

### Recipe

Recipe 是系统核心领域对象。

```
Recipe

id

title

description

ingredients[]

steps[]

tags[]

images[]

metadata
```

---

## 5.2 Ingredient

```
Ingredient

name

amount

unit

optional
```

Example:

```json
{
"name":"Chicken",
"amount":300,
"unit":"g"
}
```

---

## 5.3 Step

```
Step

order

description

duration

image
```

Example:

```json
{
"order":1,
"description":"Cut chicken",
"duration":300
}
```

---

## 5.4 Image

图片不是 Recipe 数据本体。

关系：

```
Recipe

 |
 |
Image Reference

 |
 |
Binary Asset
```

---

# 6. Storage Model

内部存储：

```
IndexedDB

Database: RecipeDB

Tables:

recipes

ingredients

steps

assets
```

---

示例：

```
recipes

id
title
description
createdAt
updatedAt

ingredients

id
recipeId
name
amount

steps

id
recipeId
order
description

assets

id
recipeId
blob
```

---

注意：

Storage Model 不等于 Export Model。

---

# 7. Export Format Design

## 7.1 File Extension

定义：

```
.recipe
```

例如：

```
kung_pao_chicken.recipe
```

---

## 7.2 Internal Format

.recipe 实际为 ZIP：

```
kung_pao_chicken.recipe

/
├── manifest.json
|
├── recipe.json
|
└── assets/
      |
      ├── cover.webp
      |
      └── step_1.webp
```

---

# 8. manifest.json

作用：

描述文件格式。

Example:

```json
{
  "format": "recipe",
  "version": "1.0",
  "createdAt": "2026-07-29",
  "generator": "Recipe PWA"
}
```

字段：

|字段|说明|
|---|---|
|format|文件类型|
|version|协议版本|
|createdAt|创建时间|
|generator|生成程序|

---

# 9. recipe.json

核心数据。

Example:

```json
{
  "id": "uuid",

  "title": "Kung Pao Chicken",

  "description": "Classic Chinese dish",

  "ingredients": [
    {
      "name": "Chicken",
      "amount": 300,
      "unit": "g"
    }
  ],

  "steps": [
    {
      "order": 1,
      "description": "Cut chicken"
    }
  ],

  "tags": [
    "Chinese",
    "Dinner"
  ],

  "images": [
    {
      "id": "cover",
      "filename": "cover.webp"
    }
  ]
}
```

---

# 10. Version Strategy

必须支持未来迁移。

采用：

```
Major.Minor
```

例如：

```
1.0
```

---

## Minor Version

兼容扩展：

```
1.0

↓

1.1
```

新增字段：

```json
{
"nutrition":{}
}
```

旧程序忽略。

---

## Major Version

破坏性变化：

```
1.x

↓

2.0
```

需要 migration。

---

# 11. Import Process

流程：

```
User selects .recipe file

        |
        v

Validate manifest

        |
        v

Check version

        |
        v

Migration

        |
        v

Import Recipe

        |
        v

Store IndexedDB
```

---

# 12. Export Process

流程：

```
Recipe Object

        |
        v

Convert to Export DTO

        |
        v

Generate recipe.json

        |
        v

Package ZIP

        |
        v

.recipe file

        |
        v

System Share API
```

---

# 13. Export DTO Design

不要：

```
Database Object
       |
       |
       Export
```

应该：

```
Domain Model

       |
       |
RecipeDTO

       |
       |
JSON
```

原因：

避免数据库结构污染协议。

---

# 14. Sharing Strategy

## Primary Method

文件分享：

```
.recipe

       |
       |
AirDrop

       |
       |
Import
```

支持：

- AirDrop
- Files
- Email
- Cloud Drive
- 微信文件

---

# 15. Image Strategy

图片限制：

不要存：

```
original photo
```

处理：

```
Camera Image

      |
      |
Resize

      |
      |
WebP compression

      |
      |
Store
```

推荐：

- Cover image: 1024px
- Step image: 720px

---

# 16. Security Considerations

## Data Ownership

用户数据：

完全属于用户。

无：

- 用户账号
- Tracking
- Server database

---

## File Validation

导入时检查：

- ZIP structure
- JSON schema
- File size
- Image type

防止：

恶意文件。

---

# 18. MVP Scope

第一版只实现：

## Must Have

✅ 创建菜谱

✅ 编辑菜谱

✅ 本地保存

✅ 搜索

✅ 导出 `.recipe`

✅ 导入 `.recipe`

---

## Later

❌ 云同步

❌ 社交

❌ 推荐算法

❌ AI 生成菜谱

❌ 营养分析

---

# Final Architecture Summary

```
                 Recipe PWA

                    |
                    |

             Domain Model

                    |
                    |

        +-----------+-----------+

        |                       |

 IndexedDB               Recipe Package

 Local Storage              Export

                                |
                                |

                         .recipe ZIP

                                |
                                |

                    AirDrop / File Share

                                |
                                |

                         Import

```

---

这个设计的核心价值是：**把 Recipe 数据协议作为长期资产，而不是把 PWA 当成终点。**

未来即使：

- 换 React/Vue
- 换数据库
- 做 iOS 原生 App
- 做 Android App

只要 `.recipe` 协议保持稳定，你的数据生态就不会被技术栈绑死。你现在真正应该优先实现的模块顺序应该是：

1. `recipe.schema.json`
2. Domain Model
3. IndexedDB 存储
4. Export/Import Service
5. UI

而不是先做页面。
