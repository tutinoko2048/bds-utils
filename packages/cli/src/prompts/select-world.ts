import * as path from 'node:path';
import pc from 'picocolors';
import { select } from '@inquirer/prompts';
import figures from '@inquirer/figures';
import { type BedrockServer, World } from '../server';

const NO_WORLDS_MESSAGE = 'There are no worlds yet: start the server once to create one.';

/**
 * 対象のワールドを決める。プロンプトは出さず、決めたワールドを表示する
 * @param name worlds/ の下のフォルダ名。省略すると server.properties の level-name のワールド
 */
export function resolveWorld(server: BedrockServer, name?: string): World {
  const world = findWorld(server, name);
  console.log(
    `${pc.green(figures.tick)} Target world: ${world.displayName} ${pc.dim(`(${path.relative(server.serverPath, world.worldPath)})`)}`,
  );
  return world;
}

/** `resolveWorld` と同じワールドを、何も表示せずに返す */
export function findWorld(server: BedrockServer, name?: string): World {
  const worldName = name ?? server.properties.getValue<string>('level-name');
  if (worldName === undefined) throw new Error('Failed to load level-name from server.properties');

  const world = server.worlds.getWorld(String(worldName));
  if (!world) {
    const names = server.worlds
      .getWorlds()
      .map((w) => w.name)
      .toSorted();
    throw new Error(
      [
        `World not found: ${worldName}${name === undefined ? ' (level-name in server.properties)' : ''}.`,
        names.length ? `Worlds in worlds/: ${names.join(', ')}` : NO_WORLDS_MESSAGE,
      ].join(' '),
    );
  }
  return world;
}

/**
 * 対象のワールドを決める。`name` がなく、ワールドが複数あるときだけ選ばせる
 * @param name worlds/ の下のフォルダ名
 */
export async function selectWorldPrompt(server: BedrockServer, name?: string): Promise<World> {
  if (name !== undefined) return resolveWorld(server, name);

  const worlds = server.worlds.getWorlds();

  if (worlds.length === 0) throw new Error(NO_WORLDS_MESSAGE);
  if (worlds.length === 1) return resolveWorld(server);

  return await select({
    message: 'Select a world:',
    choices: worlds.map((w) => ({
      name: `${w.displayName} ${pc.dim(`(${path.relative(server.serverPath, w.worldPath)})`)}`,
      value: w,
    })),
  });
}
