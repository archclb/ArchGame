import { Injectable, UnauthorizedException, BadRequestException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
@Injectable()
export class AuthService implements OnModuleInit {
 constructor(private prisma: PrismaService) {}
 async onModuleInit() {
  const username=process.env.ADMIN_USERNAME||'admin', password=process.env.ADMIN_PASSWORD||'admin12345';
  if(!await this.prisma.user.findUnique({where:{username}})) await this.prisma.user.create({data:{username,passwordHash:this.hash(password),role:'ADMIN',mustChangePassword:true}});
 }
 private hash(p:string){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex');}
 private verify(p:string,s:string){const [salt,key]=s.split(':');if(!salt||!key)return false;const a=Buffer.from(key,'hex'),b=scryptSync(p,salt,64);return a.length===b.length&&timingSafeEqual(a,b);}
 private token(u:{id:string;username:string;role:string;tokenVersion:number}){const secret=process.env.AUTH_SECRET;if(!secret)throw new Error('AUTH_SECRET is required');const p=Buffer.from(JSON.stringify({sub:u.id,username:u.username,role:u.role,ver:u.tokenVersion,exp:Math.floor(Date.now()/1000)+86400})).toString('base64url');return p+'.'+createHmac('sha256',secret).update(p).digest('base64url');}
 async login(username:string,password:string){const u=await this.prisma.user.findUnique({where:{username}});if(!u||!this.verify(password,u.passwordHash))throw new UnauthorizedException('نام کاربری یا رمز عبور اشتباه است.');return {token:this.token(u),user:{username:u.username,role:u.role,mustChangePassword:u.mustChangePassword}};}
 authenticate(t:string){try{const [p,s]=t.split('.'),secret=process.env.AUTH_SECRET;if(!p||!s||!secret)throw Error();const a=createHmac('sha256',secret).update(p).digest(),b=Buffer.from(s,'base64url');if(a.length!==b.length||!timingSafeEqual(a,b))throw Error();const d=JSON.parse(Buffer.from(p,'base64url').toString());if(d.exp<Math.floor(Date.now()/1000))throw Error();return d;}catch{throw new UnauthorizedException('نشست ورود معتبر نیست. دوباره وارد شوید.');}}
 async me(id:string){const u=await this.prisma.user.findUnique({where:{id}});if(!u)throw new UnauthorizedException();return {username:u.username,role:u.role,mustChangePassword:u.mustChangePassword};}
 async changePassword(id:string,current:string,next:string){if(next.length<10)throw new BadRequestException('رمز جدید باید حداقل ۱۰ کاراکتر باشد.');const u=await this.prisma.user.findUnique({where:{id}});if(!u||!this.verify(current,u.passwordHash))throw new UnauthorizedException('رمز فعلی اشتباه است.');const updated=await this.prisma.user.update({where:{id},data:{passwordHash:this.hash(next),mustChangePassword:false,tokenVersion:{increment:1}}});return {success:true,token:this.token(updated)};}
}