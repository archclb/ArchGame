import {Body,Controller,Get,Post,Req,UseGuards} from '@nestjs/common';
import {AuthService} from './auth.service';
import {AuthGuard} from './auth.guard';
@Controller('auth')
export class AuthController {
 constructor(private auth:AuthService){}
 @Post('login') login(@Body() b:{username:string;password:string}){return this.auth.login(b.username||'',b.password||'');}
 @UseGuards(AuthGuard) @Get('me') me(@Req() req:any){return this.auth.me(req.user.sub);}
 @UseGuards(AuthGuard) @Post('change-password') change(@Req() req:any,@Body() b:{currentPassword:string;newPassword:string}){return this.auth.changePassword(req.user.sub,b.currentPassword||'',b.newPassword||'');}
}