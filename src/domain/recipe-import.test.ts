import { describe, expect, it } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { exportRecipe } from './recipe-export-service'
import { parseRecipeImport } from './recipe-import'
import { createRecipe } from './recipe-service'

const draft = {
  format: 'mise-recipe-draft',
  version: 1,
  title: ' 番茄炒蛋 ',
  ingredients: [
    { name: '鸡蛋', amount: 2, unit: '个' },
    { name: '盐', amount: '少许', optional: true },
  ],
  steps: [{ description: '炒香番茄。', duration: 120 }, { description: '加入鸡蛋。' }],
  cookingTime: 15,
}

describe('parseRecipeImport', () => {
  it('从模型的 JSON 代码块填充菜谱表单，并可保存及重新导入', async () => {
    const result = parseRecipeImport('\uFEFF```json\n' + JSON.stringify(draft) + '\n```\n')
    if (result.kind !== 'draft') throw new Error('预期为菜谱草稿')
    expect(result.data).toMatchObject({
      title: '番茄炒蛋',
      ingredients: [
        { name: '鸡蛋', amount: 2, unit: '个', optional: false },
        { name: '盐', amount: '少许', unit: null, optional: true },
      ],
      steps: [
        { order: 1, description: '炒香番茄。', duration: 120, imageRefs: [] },
        { order: 2, description: '加入鸡蛋。', duration: null, imageRefs: [] },
      ],
      stepImages: [[], []],
      cookingTime: 15,
      classificationId: null,
    })
    const repo = new InMemoryRepository()
    const { recipe } = await createRecipe(repo, result.data)
    const file = await exportRecipe(repo, recipe.id)
    expect(parseRecipeImport(JSON.stringify(file))).toEqual({ kind: 'recipe', data: file })
    expect(() => parseRecipeImport(JSON.stringify({
      ...file,
      recipe: { ...file.recipe, currentVersionId: 'missing' },
    }))).toThrow('菜谱缺少当前版本')
  })

  it.each([
    [JSON.stringify({ ...draft, version: 2 }), '不支持此菜谱草稿版本'],
    [JSON.stringify({ ...draft, title: '   ' }), '菜名不能为空'],
    [JSON.stringify({ ...draft, ingredients: [{ name: '盐', optional: 'false' }] }), 'optional'],
    [JSON.stringify({ ...draft, steps: [{ description: '炒香番茄。', duration: -1 }] }), '时长'],
    [JSON.stringify({ format: 'mise-batch-export' }), '不是合法的 .recipe 文件'],
    ['   ', '请先粘贴菜谱 JSON'],
    ['not json', '无效的 JSON 格式'],
  ])('拒绝无法导入的内容 %s', (text, error) => {
    expect(() => parseRecipeImport(text)).toThrow(error)
  })
})
