import databaseService from './database.services'
import { ObjectId } from 'mongodb'
import { MediaType, MediaTypeQuery, PeopleFollowQuery, TweetType } from '~/constants/enums'

class SearchService {
  // async search({
  //   content,
  //   limit,
  //   page,
  //   user_id,
  //   media_type,
  //   people_follow
  // }: {
  //   limit: number
  //   page: number
  //   content: string
  //   user_id: string
  //   media_type?: MediaTypeQuery
  //   people_follow?: PeopleFollowQuery
  // }) {
  //   // const result = await databaseService.tweets
  //   //   .find({ $text: { $search: content } })
  //   //   .skip(limit * (page - 1))
  //   //   .limit(limit)
  //   //   .toArray()

  //   const match: any = {
  //     $text: {
  //       $search: content
  //     }
  //   }
  //   if (media_type) {
  //     if (media_type === MediaTypeQuery.Image) {
  //       match['medias.type'] = MediaType.Image
  //     }
  //     if (media_type === MediaTypeQuery.Video) {
  //       match['medias.type'] = MediaType.Video
  //     }
  //   }

  //   if (people_follow && people_follow === PeopleFollowQuery.following) {
  //     const user_id_owner = new ObjectId(user_id)
  //     const followed_user_ids = await databaseService.follower
  //       .find(
  //         { user_id: user_id_owner },
  //         {
  //           projection: {
  //             followed_user_id: 1,
  //             _id: 0
  //           }
  //         }
  //       )
  //       .toArray()

  //     const ids = followed_user_ids.map((item) => {
  //       return item.followed_user_id
  //     })

  //     ids.push(user_id_owner)
  //     //thêm user_id vào match để lọc ra những tweet của những người mà user đang follow và cả chính user đó
  //     match['user_id'] = {
  //       $in: ids
  //     }

  //     // console.log(ids)
  //   }

  //   const [tweets, total] = await Promise.all([
  //     databaseService.tweets
  //       .aggregate([
  //         {
  //           $match: match
  //         },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         {
  //           $unwind: {
  //             path: '$user'
  //           }
  //         },
  //         {
  //           $match: {
  //             $or: [
  //               {
  //                 audience: 0
  //               },
  //               {
  //                 $and: [
  //                   {
  //                     audience: 1
  //                   },
  //                   {
  //                     'user.twitter_circle': {
  //                       $in: [new ObjectId(user_id)]
  //                     }
  //                   }
  //                 ]
  //               }
  //             ]
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'hashtags',
  //             localField: 'hashtags',
  //             foreignField: '_id',
  //             as: 'hashtags'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'mentions',
  //             foreignField: '_id',
  //             as: 'mentions'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             mentions: {
  //               $map: {
  //                 input: '$mentions',
  //                 as: 'mention',
  //                 in: {
  //                   _id: '$$mention._id',
  //                   name: '$$mention.name',
  //                   username: '$$mention.username',
  //                   email: '$$mention.email'
  //                 }
  //               }
  //             }
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'bookmarks',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'bookmarks'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'likes',
  //             localField: '_id',
  //             foreignField: 'tweet_id',
  //             as: 'likes'
  //           }
  //         },
  //         {
  //           $lookup: {
  //             from: 'tweets',
  //             localField: '_id',
  //             foreignField: 'parent_id',
  //             as: 'tweet_children'
  //           }
  //         },
  //         {
  //           $addFields: {
  //             bookmarks: {
  //               $size: '$bookmarks'
  //             },
  //             likes: {
  //               $size: '$likes'
  //             },
  //             retweetCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'children',
  //                   cond: {
  //                     $eq: ['$$children.type', TweetType.Retweet]
  //                   }
  //                 }
  //               }
  //             },
  //             CommentCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'children',
  //                   cond: {
  //                     $eq: ['$$children.type', TweetType.Comment]
  //                   }
  //                 }
  //               }
  //             },
  //             QuoteCount: {
  //               $size: {
  //                 $filter: {
  //                   input: '$tweet_children',
  //                   as: 'children',
  //                   cond: {
  //                     $eq: ['$$children.type', TweetType.QuoteTweet]
  //                   }
  //                 }
  //               }
  //             }
  //           }
  //         },
  //         // {
  //         //   $project: {
  //         //     tweet_children: 0,
  //         //     user: {
  //         //       password: 0,
  //         //       email_verify_token: 0,
  //         //       forgot_password_token: 0,
  //         //       date_of_birth: 0,
  //         //       twitter_circle: 0
  //         //     }
  //         //   }
  //         // },
  //         {
  //           $project: {
  //             tweet_children: 0,
  //             user: {
  //               password: 0,
  //               email: 0,
  //               email_verify_token: 0,
  //               forgot_password_token: 0,
  //               date_of_birth: 0,
  //               twitter_circle: 0
  //             }
  //           }
  //         },
  //         {
  //           $skip: limit * (page - 1)
  //         },
  //         {
  //           $limit: limit
  //         }
  //       ])
  //       .toArray(),
  //     databaseService.tweets
  //       .aggregate([
  //         {
  //           $match: match
  //         },
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'user_id',
  //             foreignField: '_id',
  //             as: 'user'
  //           }
  //         },
  //         {
  //           $unwind: {
  //             path: '$user'
  //           }
  //         },
  //         {
  //           $match: {
  //             $or: [
  //               {
  //                 audience: 0
  //               },
  //               {
  //                 $and: [
  //                   {
  //                     audience: 1
  //                   },
  //                   {
  //                     'user.twitter_circle': {
  //                       $in: [new ObjectId(user_id)]
  //                     }
  //                   }
  //                 ]
  //               }
  //             ]
  //           }
  //         },
  //         {
  //           $count: 'total'
  //         }
  //       ])
  //       .toArray()
  //   ])

  //   const tweet_ids = tweets.map((tweet) => tweet._id as ObjectId)
  //   const date = new Date()
  //   await databaseService.tweets.updateMany(
  //     {
  //       _id: {
  //         $in: tweet_ids
  //       }
  //     },
  //     {
  //       $inc: { user_views: 1 },
  //       $set: {
  //         updated_at: date
  //       }
  //     }
  //   )

  //   tweets.forEach((tweet) => {
  //     tweet.updated_at = date
  //     tweet.user_views += 1
  //   })

  //   return {
  //     tweets,
  //     // total: total[0].total
  //     total: total[0]?.total || 0
  //   }
  // }
  async search({
    content,
    limit,
    page,
    user_id,
    media_type,
    people_follow
  }: {
    limit: number
    page: number
    content: string
    user_id: string
    media_type?: MediaTypeQuery
    people_follow?: PeopleFollowQuery
  }) {
    const user_id_obj = new ObjectId(user_id)

    // 1. Tách hashtag, mention, text thường
    const hashtagMatches = content.match(/#[\p{L}\p{N}_]+/gu) ?? []
    const mentionMatches = content.match(/@[\p{L}\p{N}_.]+/gu) ?? []
    const plainText = content
      .replace(/#[\p{L}\p{N}_]+/gu, '')
      .replace(/@[\p{L}\p{N}_.]+/gu, '')
      .trim()

    // 2. Lấy ID hashtag khớp
    let hashtagIds: ObjectId[] = []
    if (hashtagMatches.length > 0) {
      const names = hashtagMatches.map((h) => h.slice(1).toLowerCase())
      const hashtags = await databaseService.hashtag
        .find({ name: { $in: names } }, { projection: { _id: 1 } })
        .toArray()
      hashtagIds = hashtags.map((h) => h._id as ObjectId)
    }

    // 3. Lấy ID user khớp mention
    let mentionUserIds: ObjectId[] = []
    if (mentionMatches.length > 0) {
      const usernames = mentionMatches.map((m) => m.slice(1).toLowerCase())
      const users = await databaseService.users
        .find({ username: { $in: usernames } }, { projection: { _id: 1 } })
        .toArray()
      mentionUserIds = users.map((u) => u._id as ObjectId)
    }

    // 4. Xây dựng match: dùng $and để tất cả token đều phải khớp
    const andConditions: any[] = []

    // Text thường: chỉ dùng $text (không trộn $regex trong $or để tránh lỗi planner)
    if (plainText) {
      andConditions.push({ $text: { $search: plainText } })
    }
    if (hashtagIds.length > 0) {
      andConditions.push({ hashtags: { $in: hashtagIds } })
    }
    if (mentionUserIds.length > 0) {
      andConditions.push({ mentions: { $in: mentionUserIds } })
    }

    // Không có điều kiện nào hợp lệ -> trả rỗng
    if (andConditions.length === 0) {
      return { tweets: [], total: 0 }
    }

    const match: any = { $and: andConditions }

    // 5. Media type
    if (media_type) {
      if (media_type === MediaTypeQuery.Image) match['medias.type'] = MediaType.Image
      if (media_type === MediaTypeQuery.Video) match['medias.type'] = MediaType.Video
    }

    // 6. People follow
    if (people_follow && people_follow === PeopleFollowQuery.following) {
      const followed_user_ids = await databaseService.follower
        .find({ user_id: user_id_obj }, { projection: { followed_user_id: 1, _id: 0 } })
        .toArray()
      const ids = followed_user_ids.map((item) => item.followed_user_id)
      ids.push(user_id_obj)
      match['user_id'] = { $in: ids }
    }

    // 7. Aggregate (giữ nguyên pipeline của bạn)
    const [tweets, total] = await Promise.all([
      databaseService.tweets
        .aggregate([
          { $match: match },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: { path: '$user' } },
          {
            $match: {
              $or: [
                { audience: 0 },
                {
                  $and: [{ audience: 1 }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
                }
              ]
            }
          },
          {
            $lookup: {
              from: 'hashtags',
              localField: 'hashtags',
              foreignField: '_id',
              as: 'hashtags'
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'mentions',
              foreignField: '_id',
              as: 'mentions'
            }
          },
          {
            $addFields: {
              mentions: {
                $map: {
                  input: '$mentions',
                  as: 'mention',
                  in: {
                    _id: '$$mention._id',
                    name: '$$mention.name',
                    username: '$$mention.username',
                    email: '$$mention.email'
                  }
                }
              }
            }
          },
          {
            $lookup: {
              from: 'bookmarks',
              localField: '_id',
              foreignField: 'tweet_id',
              as: 'bookmarks'
            }
          },
          {
            $lookup: {
              from: 'likes',
              localField: '_id',
              foreignField: 'tweet_id',
              as: 'likes'
            }
          },
          {
            $lookup: {
              from: 'tweets',
              localField: '_id',
              foreignField: 'parent_id',
              as: 'tweet_children'
            }
          },
          {
            $addFields: {
              bookmarks: { $size: '$bookmarks' },
              likes: { $size: '$likes' },
              retweetCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.Retweet] }
                  }
                }
              },
              CommentCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.Comment] }
                  }
                }
              },
              QuoteCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
                  }
                }
              }
            }
          },
          {
            $project: {
              tweet_children: 0,
              user: {
                password: 0,
                email: 0,
                email_verify_token: 0,
                forgot_password_token: 0,
                date_of_birth: 0,
                twitter_circle: 0
              }
            }
          },
          { $skip: limit * (page - 1) },
          { $limit: limit }
        ])
        .toArray(),
      databaseService.tweets
        .aggregate([
          { $match: match },
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: { path: '$user' } },
          {
            $match: {
              $or: [
                { audience: 0 },
                {
                  $and: [{ audience: 1 }, { 'user.twitter_circle': { $in: [user_id_obj] } }]
                }
              ]
            }
          },
          { $count: 'total' }
        ])
        .toArray()
    ])

    const tweet_ids = tweets.map((tweet) => tweet._id as ObjectId)
    const date = new Date()
    await databaseService.tweets.updateMany(
      { _id: { $in: tweet_ids } },
      { $inc: { user_views: 1 }, $set: { updated_at: date } }
    )

    tweets.forEach((tweet) => {
      tweet.updated_at = date
      tweet.user_views += 1
    })

    return {
      tweets,
      total: total[0]?.total || 0
    }
  }
  async searchHashtags(q: string) {
    const result = await databaseService.hashtag
      .find({ name: { $regex: q, $options: 'i' } })
      .limit(10)
      .project({ _id: 0, created_at: 0 })
      .toArray()
    return result
  }
}

const searchService = new SearchService()

export default searchService
