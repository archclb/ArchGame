import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private auth: AuthService, private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (req.method === 'GET' && path.startsWith('/api/health')) return true;
    if (req.method === 'POST' && path === '/api/auth/login') return true;
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('ابتدا وارد حساب شوید.');
    const claims = this.auth.authenticate(header.slice(7));
    const user = await this.prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user || claims.ver !== user.tokenVersion) throw new UnauthorizedException('نشست ورود منقضی شده است. دوباره وارد شوید.');
    const allowedDuringPasswordChange = (req.method === 'GET' && path === '/api/auth/me') ||
      (req.method === 'POST' && path === '/api/auth/change-password');
    if (user.mustChangePassword && !allowedDuringPasswordChange) {
      throw new ForbiddenException('ابتدا باید رمز عبور اولیه را تغییر دهید.');
    }
    req.user = claims;
    return true;
  }
}
