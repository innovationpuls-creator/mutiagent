# TextField

单行输入；同一组还有多行的 `TextAreaField` 和下拉的 `SelectField`，三个的用法一样。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `label` | 字符串 | 必填，一直显示，不用占位文字代替 |
| `helperText` | 字符串 | 填之前就要知道的事 |
| `errorMessage` | 字符串 | 有值就进入出错状态 |
| `status` | `default` `success` `error` | 一般不用写，由 `errorMessage` 决定 |

其余属性和 `ref` 原样传给输入框。

```jsx
<TextField label="邮箱" value={mail} onChange={onChange}
  errorMessage={wrong ? "邮箱不完整，补上 @ 后面的部分" : undefined} />
```

**动效**：错误说明出现时轻摇一次；改对后消失。输入框本身不动。

**文案**：错误先说哪里不对，再说怎么改。

**不用 React**：

```html
<form class="form">
  <div class="text-field">
    <label class="text-field-label" for="mail">邮箱</label>
    <input class="field-control" id="mail" aria-describedby="mail-help">
    <p class="text-field-helper" id="mail-help">用来找回密码</p>
  </div>
  <div class="actions"><button class="button button-primary ot-press">保存</button></div>
</form>
```

出错时外层加 `data-status="error"`，输入框加 `aria-invalid="true"`，说明换成 `<p class="text-field-error" id="mail-help">`。

**单选和多选**，测验选项也用它，整行都能点：

```html
<fieldset class="choice-list">
  <legend>函数在一点连续，需要满足什么？</legend>
  <label class="choice"><input type="radio" name="q1">极限存在，并且等于函数值</label>
  <label class="choice"><input type="radio" name="q1">左右极限都存在就行</label>
</fieldset>
```

**无障碍**：说明和错误已经和输入框关联，读屏会一起念。错误要写明哪里不对、怎么改，不能只靠变红。
