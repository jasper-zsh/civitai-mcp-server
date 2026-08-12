import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ZodRawShape } from 'zod';
import { z } from 'zod';
import { parseConfig } from '../src/config.js';
import { browseTools } from '../src/tools/browse.js';
import { buildServices, type Services, type ToolResult } from '../src/tools/helpers.js';

type Handler = (args: Record<string, unknown>, services: Services) => Promise<ToolResult>;

function collect(): Map<string, { schema: ZodRawShape; handler: Handler }> {
  const tools = new Map<string, { schema: ZodRawShape; handler: Handler }>();
  const reg = ((name: string, config: { inputSchema?: ZodRawShape }, handler: Handler) => {
    tools.set(name, { schema: config.inputSchema ?? {}, handler });
  }) as unknown as never;
  browseTools(reg);
  return tools;
}

function services(): Services {
  return buildServices(parseConfig({ CIVITAI_API_URL: 'https://x.test' }));
}

function parse(schema: ZodRawShape, args: Record<string, unknown>): Record<string, unknown> {
  return z.object(schema).parse(args) as Record<string, unknown>;
}

afterEach(() => vi.restoreAllMocks());

describe('browse NSFW switch', () => {
  it('passes nsfw=true to model search', async () => {
    const { schema, handler } = collect().get('search_models')!;
    const svc = services();
    const get = vi.spyOn(svc.rest, 'get').mockResolvedValue({ items: [] });

    await handler(parse(schema, { nsfw: true }), svc);

    expect(get).toHaveBeenCalledWith('/models', expect.objectContaining({ nsfw: true }));
  });

  it('requests every image rating when nsfw=true', async () => {
    const { schema, handler } = collect().get('search_images')!;
    const svc = services();
    const get = vi.spyOn(svc.rest, 'get').mockResolvedValue({ items: [] });

    await handler(parse(schema, { nsfw: true }), svc);

    expect(get).toHaveBeenCalledWith('/images', expect.objectContaining({ browsingLevel: 31 }));
  });

  it('requests every image rating when fetching NSFW image details', async () => {
    const { schema, handler } = collect().get('get_image')!;
    const svc = services();
    const get = vi.spyOn(svc.rest, 'get').mockResolvedValue({
      items: [{ id: 1, nsfwLevel: 'X' }],
    });

    await handler(parse(schema, { ids: [1], nsfw: true }), svc);

    expect(get).toHaveBeenCalledWith('/images', {
      imageId: 1,
      withMeta: true,
      browsingLevel: 31,
    });
  });

  it('keeps the upstream default filtering when nsfw is omitted or false', async () => {
    const { schema, handler } = collect().get('search_images')!;
    const svc = services();
    const get = vi.spyOn(svc.rest, 'get').mockResolvedValue({ items: [] });

    await handler(parse(schema, {}), svc);
    await handler(parse(schema, { nsfw: false }), svc);

    for (const [, params] of get.mock.calls) {
      expect(params).toMatchObject({ browsingLevel: undefined });
    }
  });
});
