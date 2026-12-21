import * as path from 'node:path';
import { ServerProperties } from './properties';
import { WorldManager } from './world-manager';

export class BedrockServer {
  public readonly properties: ServerProperties;
  public readonly worlds: WorldManager;

  constructor(public readonly serverPath: string) {
    this.properties = new ServerProperties(serverPath, path.join(serverPath, 'server.properties'));
    this.worlds = new WorldManager(serverPath, path.join(serverPath, 'worlds'));
  }
}
