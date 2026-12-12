## 文書ブロック混在テスト

> 最上位の引用

- 親項目A

  > 親階層の引用
  > 2行目の引用

  | 項目 | 値 |
  | --- | --- |
  | ああ | いい |

  ```json
  {"name": "Forger", "value": 100}
  ```

  :::note alert
  親階層のAlert
  :::

  - 子項目A

    > 子階層の引用

    | 項目 | 値 |
    | --- | --- |
    | うう | ええ |

    ```python
    print("Hello Forger")
    ```

    :::note info
    子階層のInfo
    :::

    <dl>
    <dt>Context</dt>
    <dd>目的・背景・方針</dd>
    </dl>

    <details open><summary>JSONサンプル</summary>

    ```json
    {"read_only": true}
    ```

    </details>

    ---

  - 子項目B

- 親項目B

---

```text
最上位のコード
```

:::note alert
最上位のAlert
:::
