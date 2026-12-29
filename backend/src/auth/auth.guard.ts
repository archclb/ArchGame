import {CanActivate,ExecutionContext,Injectable,UnauthorizedException} from '@nestjs/common';
import {AuthService} from './auth.service';
@Injectable()
export class AuthGuard implements CanActivate {
 constructor(private auth:AuthService){}
 canActivate(context:ExecutionContext){const req=context.switchToHttp().getRequest();if(req.method==='GET'&&req.url.startsWith('/api/health'))return true;if(req.method==='POST'&&req.url.startsWith('/api/auth/login'))return true;const h=req.headers.authorization||'';if(!h.startsWith('Bearer '))throw new UnauthorizedException('ابتدا وارد حساب شوید.');req.user=this.auth.authenticate(h.slice(7));return true;}
}