import LikeTweet from '~/models/schemas/Like.schema'
import databaseService from './database.services'
import { ObjectId } from 'mongodb'
import { NotificationType, TweetAudience, TweetType } from '~/constants/enums'
import Notification from '~/models/schemas/Notification.schema'

class LikesService {
  async LikeTweet(tweet_id: string, user_id: string) {
    // 1. CHECK XEM ĐÃ LIKE CHƯA (Để tránh spam thông báo & lỗi DB)
    const existingLike = await databaseService.like.findOne({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    if (existingLike) {
      return existingLike
    }

    const newLike = await databaseService.like.insertOne(
      new LikeTweet({
        user_id: new ObjectId(user_id),
        tweet_id: new ObjectId(tweet_id)
      })
    )
    const tweet = await databaseService.tweets.findOne({ _id: new ObjectId(tweet_id) })

    // nếu tweet tồn tại và người like không phải là chủ sở hữu tweet thì mới tạo thông báo
    if (tweet && tweet.user_id.toString() !== user_id) {
      await databaseService.notification.insertOne(
        new Notification({
          sender_id: new ObjectId(user_id),
          receiver_id: new ObjectId(tweet.user_id),
          type: NotificationType.LIKE,
          tweet_id: new ObjectId(tweet_id)
        })
      )
    }
    return newLike
  }

  async unLikeTweet(tweet_id: string, user_id: string) {
    const result = await databaseService.like.findOneAndDelete({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    return result
  }

  async ListLikedTweets({ user_id, limit, page }: { user_id: string; limit: number; page: number }) {
    const [result, total] = await Promise.all([
      databaseService.like
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          { $sort: { created_at: -1 } },
          { $skip: limit * (page - 1) },
          { $limit: limit },

          // 1. Lấy thông tin Tweet gốc (giữ nguyên logic lọc gốc)
          {
            $lookup: {
              from: 'tweets',
              localField: 'tweet_id',
              foreignField: '_id',
              as: 'tweets'
            }
          },
          { $unwind: '$tweets' },
          {
            $match: {
              'tweets.audience': { $in: [TweetAudience.Everyone, TweetAudience.TwitterCircle] }
            }
          },

          // 2. Đưa tweets lên root cho phẳng + giữ lại liked_at
          {
            $replaceRoot: {
              newRoot: {
                $mergeObjects: ['$tweets', { liked_at: '$created_at' }]
              }
            }
          },

          // 3. Lấy thông tin Tác giả (đổi tên thành user giống getnewFeeds)
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: '$user' },

          // 4. Lookup hashtags & mentions thành object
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

          // 5. Đếm likes, bookmarks, retweetCount, CommentCount, QuoteCount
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

          // 6. Ẩn field nhạy cảm
          {
            $project: {
              tweet_children: 0,
              'user.password': 0,
              'user.email': 0,
              'user.email_verify_token': 0,
              'user.forgot_password_token': 0,
              'user.date_of_birth': 0,
              'user.twitter_circle': 0
            }
          }
        ])
        .toArray(),
      databaseService.like.countDocuments({
        user_id: new ObjectId(user_id)
      })
    ])
    return { result, total }
  }
}

const likesService = new LikesService()

export default likesService
