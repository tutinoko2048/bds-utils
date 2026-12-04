import * as path from 'node:path';
import { Logger } from './Logger';
import { BedrockDedicatedServer } from './BedrockDedicatedServer';

const logger = new Logger('Launcher', 'yellow');

logger.info('Starting launcher...');

class VanillaBedrockDedicatedServer extends BedrockDedicatedServer {
  executable = path.join(process.cwd(), './bedrock_server.exe');
}

const server = new VanillaBedrockDedicatedServer();
void server.start();
setTimeout(() => {
  void server.stop();
}, 3_000);
