# DeepSeek Harness - CVR

## 该repo正在进行对比其他第三方社区版本源码和文件树，进行减少对官方包的基础依赖。

1. DSH-CVR.txt — 254,790 行（28.65 MB；其中 157,034 行是 node_modules、969 行是 .git，其余 96,787 行）
2. DSH-tauri-example-.txt — 38,258 行（2.99 MB；其中 .git 693 行）
3. DSHU--example-.txt — 32,110 行（1.80 MB；其中 .git 45 行）
4. deepseek-harness-desktop.txt — 6,492 行（0.32 MB；其中 .git 44 行）
5. deepseek-harness-studio.txt — 9,763 行（0.56 MB；其中 .git 44 行）

- 改完之后（根据studio进行修改）: 9.8MB (txt)

=== 1. ROOT node_modules TREE SIZE ===
node_modules lines=81350 bytes=8.06 MB
=== 2. ALL NON-node_modules TREE SIZE (with lib/) ===
with-lib lines=17011 bytes=0.96 MB
=== 3. CLEAN SOURCE TREE (skip .git, node_modules, built */lib) ===
clean-src lines=9931 bytes=0.57 MB

## 来源：

- GNU General Public License v3.0:`clash verge rev/clash verge rev` <see license.md>

- MIT:`fufankeji/deepseek-harness-studio` <see LICENSE>

- MIT:`kanghelyu/dsh-deepseek-flow` <see LICENSE>

--all fork/clone in github.com

--技术验证：clash verge rev-llm repo [CVR-LLM][(https://github.com/LG-leo/clash-verge-rev-llm)]

- Other change:<see LICENSE>:MIT; 相关deepseek harness 少部分代码进行了修复和重构处理，并进行修改，硬连接/减少硬连接将会在明年1～2月删除。该repo永久不会随官方更新 [12月28日因action多轮出错后声明]

- Other change:<see LICENSE>:MIT; 因为作者没有足够能力处理相对应近百个BUG，因此用了社区版的repo。 详情请见：[github_upload_02c05c1](https://github.com/LG-leo/DSH-CVR/commit/02c05c12c956c80d1c4515037c3ce237965c25b5)

---

# Bug Report

1. - System.Text.Json 11.0.0 出现了 NU1903 高危漏洞警告。<windows><官方自带>

---
