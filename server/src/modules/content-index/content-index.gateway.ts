import { ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, OnGatewayDisconnect, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Permission, type AuthenticationMethod } from '@bookorbit/types';
import type { Server, Socket } from 'socket.io';
import type { RequestUser } from '../../common/types/request-user';
import { AuthService } from '../auth/auth.service';
import { rejectSocketConnection } from '../../common/utils/ws-auth.utils';
import { wsCorsOrigin } from '../../common/utils/ws-cors.utils';

export const CONTENT_INDEX_PROGRESS_EVENT = 'content-index:progress';

@WebSocketGateway({ namespace: '/content-index', cors: { origin: wsCorsOrigin() } })
export class ContentIndexGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(ContentIndexGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      if (!token) throw new UnauthorizedException('No token provided');
      const payload = this.jwtService.verify<{ sub: number; ver: number; sid?: number; amr?: AuthenticationMethod }>(token, {
        algorithms: ['HS256'],
      });
      const user = await this.authService.validateSessionUser(payload.sub, payload.ver, payload.amr ?? 'legacy', payload.sid);
      if (!user) throw new UnauthorizedException('User not found or token revoked');
      if (!user.isSuperuser && !user.permissions.includes(Permission.ManageLibraries)) {
        throw new ForbiddenException('Missing permission: manage_libraries');
      }
      (client.data as { user?: RequestUser }).user = user;
    } catch (error) {
      this.logger.warn(`WS rejected: ${(error as Error).message}`);
      rejectSocketConnection(client, error);
    }
  }

  handleDisconnect(): void {}

  emitProgress(progress: { enabled: boolean; paused: boolean; statuses: unknown }): void {
    this.server?.emit(CONTENT_INDEX_PROGRESS_EVENT, progress);
  }
}
