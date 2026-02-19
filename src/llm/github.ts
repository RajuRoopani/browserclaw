import { OpenAIProvider } from './openai'

export class GithubProvider extends OpenAIProvider {
  constructor(apiKey: string, model: string) {
    super(apiKey, model, 'https://models.inference.ai.azure.com')
  }
}
