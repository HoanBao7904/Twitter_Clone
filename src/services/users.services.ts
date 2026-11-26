import User from '~/models/schemas/User.schema'
import databaseService from './database.services'
import { RegisterRequestBody, UpdateReqBody } from '~/models/requests/User.request'
import { HashPassword } from '~/utils/crypto'
import { SignToken, verifyToken } from '~/utils/jwt'
import { TokenTypes, UserVerifyStatus } from '~/constants/enums'
import RefreshToken from '~/models/schemas/RefreshToken.schemas'
import { ObjectId } from 'mongodb'
import dotenv from 'dotenv'
import { ErrorWithStatus } from '~/models/Errors'
import { httpStatus } from '~/constants/httpStatus'
import Follower from '~/models/schemas/Follower.schema'
import axios from 'axios'
import { sendForgotPasswordEmail, sendRegisterVerifyEmail } from '~/utils/email'
import { envConfig } from '~/constants/config'
// import { match } from 'assert'
// import { $ } from '@faker-js/faker/dist/core-BMOHu6e5'

dotenv.config()
class UsersServices {
  private signAccessToken({ user_id, verify }: { user_id: string; verify: UserVerifyStatus }) {
    return SignToken({
      payload: {
        user_id,
        token_type: TokenTypes.AccessToken,
        verify
      },
      privateKey: envConfig.jwtSecretAccessToken,
      options: {
        expiresIn: envConfig.accessTokenExpiresIn
      }
    })
  }

  private signRefreshToken({ user_id, verify, exp }: { user_id: string; verify: UserVerifyStatus; exp?: number }) {
    if (exp) {
      return SignToken({
        payload: {
          user_id,
          token_type: TokenTypes.RefreshToken,
          verify,
          exp
        },
        privateKey: envConfig.jwtScretRefreshToken
      })
    }
    return SignToken({
      payload: {
        user_id,
        token_type: TokenTypes.RefreshToken,
        verify
      },
      privateKey: envConfig.jwtScretRefreshToken,
      options: {
        expiresIn: envConfig.refreshTokenExpiresIn
      }
    })
  }

  private signEmailVerifyToken({ user_id, verify }: { user_id: string; verify: UserVerifyStatus }) {
    return SignToken({
      payload: {
        user_id,
        token_type: TokenTypes.EmailVerifyToken,
        verify
      },
      privateKey: envConfig.jwtSecretEmailVerifyToken,
      options: {
        expiresIn: envConfig.emailVerifyTokenExpiresIn
      }
    })
  }

  private signForgotpasswordToken({ user_id, verify }: { user_id: string; verify: UserVerifyStatus }) {
    return SignToken({
      payload: {
        user_id,
        token_type: TokenTypes.ForgotPasswordToken,
        verify
      },
      privateKey: envConfig.jwtSecretForgotPasswordToken,
      options: {
        expiresIn: envConfig.fogotPasswordTokenExpiresIn
      }
    })
  }

  private SignAccessAndRefreshToken({ user_id, verify }: { user_id: string; verify: UserVerifyStatus }) {
    return Promise.all([this.signAccessToken({ user_id, verify }), this.signRefreshToken({ user_id, verify })])
  }

  private decodeRefreshToken(refresh_token: string) {
    return verifyToken({
      token: refresh_token,
      secretOrPublickey: envConfig.jwtScretRefreshToken
    })
  }

  async registerUser(payload: RegisterRequestBody) {
    const user_id = new ObjectId()
    const email_verify_token = await this.signEmailVerifyToken({
      user_id: user_id.toString(),
      verify: UserVerifyStatus.Unverified
    })
    // console.log(email_verify_token)
    //flow verify email
    /**
     * 1 server send email user
     * 2 user click link in email
     * 3.client send request to server with email_verify_token
     * 4.server verify email_verify_token
     * 5. client nhận access_token and refresh_token
     */
    await sendRegisterVerifyEmail(payload.email, email_verify_token)

    await databaseService.users.insertOne(
      new User({
        ...payload,
        _id: user_id,
        email_verify_token,
        username: `user${user_id.toString()}`, //default
        date_of_birth: new Date(payload.date_Of_Birth),
        password: HashPassword(payload.password)
      })
    )
    // const userid = result.insertedId.toString()
    // const [acess_token, refresh_token] = await Promise.all([
    //   this.signAccessToken(userid),
    //   this.signRefreshToken(userid)
    // ])

    const [access_token, refresh_token] = await this.SignAccessAndRefreshToken({
      user_id: user_id.toString(),
      verify: UserVerifyStatus.Unverified
    })
    const { exp, iat } = await this.decodeRefreshToken(refresh_token)
    await databaseService.refreshtokens.insertOne(
      new RefreshToken({ token: refresh_token, user_id: new ObjectId(user_id.toString()), exp, iat })
    )

    return {
      access_token,
      refresh_token,
      user_id
    }
  }

  async loginUser({ user_id, verify }: { user_id: string; verify: UserVerifyStatus }) {
    const [access_token, refresh_token] = await this.SignAccessAndRefreshToken({ user_id: user_id, verify: verify })
    const { exp, iat } = await this.decodeRefreshToken(refresh_token)
    await databaseService.refreshtokens.insertOne(
      new RefreshToken({ token: refresh_token, user_id: new ObjectId(user_id), exp, iat })
    )
    return {
      access_token,
      refresh_token
    }
  }

  private async getOauthGoogleToken(code: string) {
    const body = {
      code: code,
      client_id: envConfig.googleClientId,
      client_secret: envConfig.googleClientSecret,
      redirect_uri: envConfig.googleRedirectUri,
      grant_type: 'authorization_code'
    }
    const { data } = await axios.post('https://oauth2.googleapis.com/token', body, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    }) //defaut google requirement
    return data as {
      access_token: string
      id_token: string
    }
  }

  private async getGoogleUserInfo(access_token: string, token_id: string) {
    const { data } = await axios.get('https://www.googleapis.com/oauth2/v1/userinfo', {
      params: { access_token: access_token, alt: 'json' },
      headers: {
        Authorization: `Bearer ${token_id}`
      }
    })
    return data as {
      id: string
      email: string
      verified_email: boolean
      name: string
      given_name: string
      family_name: string
      picture: string
      locale: string
    }
  }

  async oauth(code: string) {
    const data = await this.getOauthGoogleToken(code)
    const userinfo = await this.getGoogleUserInfo(data.access_token, data.id_token)
    if (!userinfo.verified_email) {
      throw new ErrorWithStatus({
        message: 'chua verify gmail',
        status: 400
      })
    }
    //kiem tra email duoc dki chua
    const user = await databaseService.users.findOne({ email: userinfo.email })
    if (user) {
      const [access_token, refresh_token] = await this.SignAccessAndRefreshToken({
        user_id: user._id.toString(),
        verify: user.verify
      })
      const { exp, iat } = await this.decodeRefreshToken(refresh_token)
      await databaseService.refreshtokens.insertOne(
        new RefreshToken({ token: refresh_token, user_id: new ObjectId(user._id.toString()), exp, iat })
      )

      return {
        access_token,
        refresh_token,
        newUser: false,
        verify: UserVerifyStatus.Verified
      }
    } else {
      const password = Math.random().toString(36).substring(2, 7)
      //khong co tao moi
      const data = await this.registerUser({
        name: userinfo.name,
        email: userinfo.email,
        date_Of_Birth: new Date().toISOString(),
        password: password,
        confirm_Password: password
      })
      return { ...data, newUser: true, verify: UserVerifyStatus.Unverified }
    }
  }

  async CheckEmail(value: string) {
    const user = await databaseService.users.findOne({ email: value })
    return user
  }

  async logout(refresh_token: string) {
    await databaseService.refreshtokens.deleteOne({ token: refresh_token })
    // console.log('result: ', result)
    return {
      message: 'logout is success'
    }
  }

  async refershToken({
    user_id,
    verify,
    refresh_Token,
    exp
  }: {
    user_id: string
    verify: UserVerifyStatus
    refresh_Token: string
    exp: number
  }) {
    const [new_access_token, new_refresh_token] = await Promise.all([
      this.signAccessToken({ user_id, verify }),
      this.signRefreshToken({ user_id, verify, exp }),
      databaseService.refreshtokens.deleteOne({ token: refresh_Token })
    ])
    const decodeRefreshToken = await this.decodeRefreshToken(new_refresh_token)
    await databaseService.refreshtokens.insertOne(
      new RefreshToken({
        user_id: new ObjectId(user_id),
        token: new_refresh_token,
        exp: decodeRefreshToken.exp,
        iat: decodeRefreshToken.iat
      })
    )

    return {
      access_token: new_access_token,
      refresh_token: new_refresh_token
    }
  }

  async verifyEmail(user_id: string) {
    const [token] = await Promise.all([
      this.SignAccessAndRefreshToken({ user_id: user_id, verify: UserVerifyStatus.Verified }),
      databaseService.users.updateOne(
        {
          _id: new ObjectId(user_id)
        },
        {
          $set: {
            email_verify_token: '',
            verify: UserVerifyStatus.Verified
            // updated_at: new Date() //tạo giá trị cập nhập
          },

          $currentDate: {
            //mongoDb cập nhập giá tri date, làm cánh này commnet cái updateat chỗ set
            updated_at: true
          }
        }
      )
    ])
    const [access_token, refresh_token] = token
    const { exp, iat } = await this.decodeRefreshToken(refresh_token)
    await databaseService.refreshtokens.insertOne(
      new RefreshToken({ user_id: new ObjectId(user_id), token: refresh_token, exp, iat })
    )
    return {
      access_token,
      refresh_token
    }
  }

  async resendVerifyEmail(user_id: string, email: string) {
    const email_verify_token = await this.signEmailVerifyToken({
      user_id: user_id,
      verify: UserVerifyStatus.Unverified
    })
    await sendRegisterVerifyEmail(email, email_verify_token)
    //giả xử đây là gửi email(chưa làm chức năng này)
    // console.log('email verify token: ', email_verify_token)
    //cập nhập lại giá trị email verify token trong collection user
    await databaseService.users.updateOne(
      { _id: new ObjectId(user_id) },
      {
        $set: {
          email_verify_token
        },
        $currentDate: {
          updated_at: true
        }
      }
    )
    return {
      message: 'verify is succes'
    }
  }

  async forgotPassword({ user_id, verify, email }: { user_id: string; verify: UserVerifyStatus; email: string }) {
    const forgot_password_token = await this.signForgotpasswordToken({ user_id, verify })
    // console.log('forgot_password_token:', forgot_password_token)
    await sendForgotPasswordEmail(email, forgot_password_token)
    await databaseService.users.updateOne(
      { _id: new ObjectId(user_id) },
      {
        $set: {
          forgot_password_token: forgot_password_token
        },
        $currentDate: {
          updated_at: true
        }
      }
    )
    console.log('forgot_password_token :', forgot_password_token)
    return {
      message: 'check email to reset passworld'
    }
    //gui email kem duong link den nguoi dung: http://twitter.com/forgot-password?token=token
  }

  async resetPassword(user_id: string, password: string) {
    await databaseService.users.updateOne(
      { _id: new ObjectId(user_id) },
      {
        $set: {
          forgot_password_token: '',
          password: HashPassword(password),
          updated_at: new Date()
        }
      }
    )
    return {
      message: 'reset password success'
    }
  }

  async getMe(user_id: string) {
    const [following, follower, user] = await Promise.all([
      databaseService.follower
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'followed_user_id',
              foreignField: '_id',
              as: 'following'
            }
          },
          {
            $unwind: {
              path: '$following'
            }
          },
          {
            $count: 'total'
          }
        ])
        .toArray(),
      databaseService.follower
        .aggregate([
          {
            $match: {
              followed_user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'followed_user_id',
              foreignField: '_id',
              as: 'follower'
            }
          },
          {
            $unwind: {
              path: '$follower'
            }
          },
          {
            $count: 'total'
          }
        ])
        .toArray(),
      databaseService.users.findOne(
        { _id: new ObjectId(user_id) },
        {
          projection: {
            forgot_password_token: 0,
            email_verify_token: 0,
            password: 0
          }
        }
      )
    ])

    return {
      follower: follower[0]?.total,
      following: following[0]?.total,
      user
    }
  }
  async updateMe(user_id: string, payload: UpdateReqBody) {
    const _payload = payload.date_of_birth ? { ...payload, date_of_birth: new Date(payload.date_of_birth) } : payload
    // có hai lựa chọn 1 update 2 findoneandUpdate(thz này vừa update vừa trả về document mới cho user)
    const user = await databaseService.users.findOneAndUpdate(
      { _id: new ObjectId(user_id) },
      {
        $set: {
          ...(_payload as UpdateReqBody & { date_of_birth?: Date })
        },
        $currentDate: {
          updated_at: true
        }
      },
      {
        returnDocument: 'after',
        projection: {
          password: 0,
          email_verify_token: 0,
          forgot_password_token: 0
        }
      }
    )
    return user
  }
  async getProfile(username: string) {
    const user = await databaseService.users.findOne(
      { username: username },
      {
        projection: {
          password: 0,
          email_verify_token: 0,
          forgot_password_token: 0,
          verify: 0,
          created_at: 0,
          updated_at: 0
        }
      }
    )
    if (user === null) {
      throw new ErrorWithStatus({
        message: 'user not found',
        status: httpStatus.NOT_FOUND
      })
    }
    return user
  }

  async follower(user_id: string, follower_user_id: string) {
    const follower = await databaseService.follower.findOne({
      user_id: new ObjectId(user_id),
      followed_user_id: new ObjectId(follower_user_id)
    })

    if (follower === null) {
      await databaseService.follower.insertOne(
        new Follower({
          followed_user_id: new ObjectId(follower_user_id),
          user_id: new ObjectId(user_id)
        })
      )

      return {
        message: 'follow success'
      }
    }
    return {
      message: 'Da Follower'
    }
  }

  async unFollower(user_id: string, followed_user_id: string) {
    const { deletedCount } = await databaseService.follower.deleteOne({
      user_id: new ObjectId(user_id),
      followed_user_id: new ObjectId(followed_user_id)
    })

    return {
      message: deletedCount > 0 ? 'Bỏ theo dõi thành công' : 'Bạn chưa theo dõi người này'
    }
  }

  async removeFollower({ user_id, followed_user_id }: { user_id: string; followed_user_id: string }) {
    const result = await databaseService.follower.findOneAndDelete({
      user_id: new ObjectId(user_id),
      followed_user_id: new ObjectId(followed_user_id)
    })
    // result.
    let message
    if (result.value) {
      message = 'Follower removed successfully'
    } else {
      message = 'Follower not found'
    }

    return {
      message: message
    }
  }

  async ChangePassword(user_id: string, password: string) {
    await databaseService.users.updateOne(
      { _id: new ObjectId(user_id) },
      {
        $set: {
          password: HashPassword(password)
        }
      }
    )

    return {
      message: 'changePassword is success'
      // changePass
    }
  }

  async ramDomListUsers(excludedUserIds: ObjectId[]) {
    const randomUsers = await databaseService.users
      .aggregate([
        { $match: { _id: { $nin: excludedUserIds } } },
        { $sample: { size: 50 } },
        { $project: { password: 0, email_verify_token: 0, forgot_password_token: 0 } }
      ])
      .toArray()
    return randomUsers
  }

  async followingService({ user_id, limit, page }: { user_id: string; page: number; limit: number }) {
    const [followings, total] = await Promise.all([
      databaseService.follower
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'followed_user_id',
              foreignField: '_id',
              as: 'following'
            }
          },
          {
            $unwind: {
              path: '$following'
            }
          },
          {
            $skip: limit * (page - 1)
          },
          {
            $limit: limit
          },
          {
            $project: {
              following: {
                _id: '$following._id',
                name: '$following.name',
                username: '$following.username',
                bio: '$following.bio',
                avatar: '$following.avatar',
                is_following: { $literal: true }
              },
              _id: 0
            }
          }
        ])
        .toArray(),
      databaseService.follower
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'followed_user_id',
              foreignField: '_id',
              as: 'following'
            }
          },
          {
            $unwind: {
              path: '$following'
            }
          },
          { $count: 'total' }
        ])
        .toArray()
    ])
    return {
      followings,
      total: total[0]?.total || 0
    }
  }

  async followerService({ user_id, limit, page }: { user_id: string; page: number; limit: number }) {
    const [result, total] = await Promise.all([
      databaseService.follower
        .aggregate([
          {
            $match: {
              followed_user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'follower'
            }
          },
          {
            $unwind: {
              path: '$follower'
            }
          },
          { $skip: limit * (page - 1) },
          { $limit: limit },
          {
            $project: {
              following: {
                _id: '$follower._id',
                name: '$follower.name',
                username: '$follower.username',
                bio: '$follower.bio',
                avatar: '$follower.avatar',
                is_following: { $literal: true }
              },
              _id: 0
            }
          }
        ])
        .toArray(),
      databaseService.follower
        .aggregate([
          {
            $match: {
              followed_user_id: new ObjectId(user_id)
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'follower'
            }
          },
          {
            $unwind: {
              path: '$follower'
            }
          },
          {
            $count: 'total'
          }
        ])
        .toArray()
    ])
    return {
      total: total[0]?.total || 0,
      result
    }
  }

  async checkUserInCircle(user_id: string, followed_user_id: string) {
    const count = await databaseService.follower.countDocuments({
      $or: [
        { user_id: new ObjectId(user_id), followed_user_id: new ObjectId(followed_user_id) },
        { user_id: new ObjectId(followed_user_id), followed_user_id: new ObjectId(user_id) }
      ]
    })
    return count === 2
  }
  async addUserInCircle(user_id: string, followed_user_id: string) {
    const isMutual = await this.checkUserInCircle(user_id, followed_user_id)

    if (!isMutual) {
      throw new ErrorWithStatus({
        message: 'Chỉ có thể thêm bạn thân khi cả 2 đã follow nhau',
        status: 400
      })
    }

    await databaseService.users.updateOne(
      { _id: new ObjectId(user_id) },
      { $addToSet: { twitter_circle: new ObjectId(followed_user_id) } }
    )

    return 'Thêm vào bạn thân thành công'
  }

  async unUserInCircle(user_id: string, followed_user_id: string) {
    //check xem có phải là bạn thân không
    const user = await databaseService.users.findOne({
      _id: new ObjectId(user_id),
      twitter_circle: new ObjectId(followed_user_id)
    })

    if (!user) {
      throw new ErrorWithStatus({
        message: 'Người dùng này không phải là bạn thân',
        status: 400
      })
    }
    await databaseService.users.updateOne(
      {
        _id: new ObjectId(user_id)
      },
      { $pull: { twitter_circle: new ObjectId(followed_user_id) } }
    )
    return 'Xóa khỏi bạn thân thành công'
  }
  async searchUser(q: string, user_id: string) {
    const user_id_owner = new ObjectId(user_id)

    // 1. Lấy danh sách ID những người mình đang follow
    const followed_users = await databaseService.follower
      .find({ user_id: user_id_owner }, { projection: { followed_user_id: 1, _id: 0 } })
      .toArray()

    const followedIds = followed_users.map((item) => item.followed_user_id)

    // 2. Query tìm kiếm
    const searchResult = await databaseService.users
      .aggregate([
        {
          $match: {
            $or: [{ name: { $regex: q, $options: 'i' } }, { username: { $regex: q, $options: 'i' } }]
          }
        },
        // 3. THÊM ĐIỂM ƯU TIÊN
        {
          $addFields: {
            // tìm ra những người theo từ khóa so sánh với danh sách theo dõi
            is_followed: { $in: ['$_id', followedIds] }
          }
        },

        {
          $sort: {
            is_followed: -1, // -1 là giảm dần (1 lên trước, 0 ra sau)
            username: 1, // Nếu cùng điểm ưu tiên thì xếp theo username A-Z
            name: 1 // Nếu cùng điểm ưu tiên thì xếp theo tên A-Z
          }
        },

        { $limit: 10 },

        {
          $project: {
            _id: 1,
            name: 1,
            username: 1,
            avatar: 1,
            is_followed: 1
          }
        }
      ])
      .toArray()

    return searchResult
  }
}

const usersServices = new UsersServices()
export default usersServices
