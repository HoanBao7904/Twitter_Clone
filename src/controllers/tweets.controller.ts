import { Request, Response } from 'express'
import { ParamsDictionary } from 'express-serve-static-core'
import { TweetType } from '~/constants/enums'
import { bodyRetweet, PaginationQuery, TweetParam, TweetQuery, TweetRequestBody } from '~/models/requests/Tweet.request'
import { Tokenpayload } from '~/models/requests/User.request'
import tweetsServices from '~/services/tweets.services'
export const createtweetController = async (req: Request<ParamsDictionary, any, TweetRequestBody>, res: Response) => {
  const { user_id } = req.decoded_authorization as Tokenpayload
  const result = await tweetsServices.createTweet(user_id, req.body)

  return res.json({
    message: 'createTweet SuccessFully',
    result: result
  })
}
//  async unbookMarkTweet(tweet_id: string, user_id: string) {

export const getTweetController = async (req: Request<TweetParam, any, any, TweetQuery>, res: Response) => {
  //nếu query chỗ này thì vấn đề query vào db 2 lần vì trước đó query chỗ validate rồi
  const result = await tweetsServices.increaseView(req.params.tweet_id as string, req.decoded_authorization?.user_id)
  // console.log('result', result)

  const tweet = {
    ...req.tweet,
    guest_views: result.guest_views,
    user_views: result.user_views,
    updated_at: result.updated_at
  }

  return res.json({
    message: 'Get Tweet SuccessFully',
    result: tweet
  })
}

export const getTweetChirldrenController = async (req: Request, res: Response) => {
  const tweet_type = Number(req.query.tweet_type as string) as TweetType
  const limit = Number(req.query.limit)
  const page = Number(req.query.page)
  const user_id = req.decoded_authorization?.user_id
  const { tweetsComent, total } = await tweetsServices.getTweerChilrdren({
    tweet_id: req.params.tweet_id as string,
    tweet_type,
    limit,
    page,
    user_id: user_id as string
  })
  return res.json({
    message: 'Get Tweet Chirldren SuccessFully',
    tweets: tweetsComent,
    page: page,
    limit: limit,
    total: total,
    total_page: Math.ceil(total / limit)
  })
}

// export const getNewsfeedController = async (req: Request<any, any, any, PaginationQuery>, res: Response) => {
//   const { user_id } = req.decoded_authorization as Tokenpayload
//   const limit = Number(req.query.limit) || 10
//   const page = Number(req.query.page) || 1

//   const result = await tweetsServices.getnewFeeds({ user_id, page, limit })

//   return res.json({
//     message: 'Get new feed SuccessFully',
//     result: {
//       tweets: result.tweets,
//       limit: limit,
//       page: page,
//       total: result.total,
//       total_page: Math.ceil(result.total / limit) // Tính tổng số trang
//     }
//   })
// }

export const getNewsfeedController = async (req: Request<any, any, any, PaginationQuery>, res: Response) => {
  // ✅ Dùng optional chaining, không destructure trực tiếp
  const user_id = req.decoded_authorization?.user_id
  const limit = Number(req.query.limit) || 10
  const page = Number(req.query.page) || 1

  const result = await tweetsServices.getnewFeeds({ user_id, page, limit })

  return res.json({
    message: 'Get new feed SuccessFully',
    result: {
      tweets: result.tweets,
      limit,
      page,
      total: result.total,
      total_page: Math.ceil(result.total / limit)
    }
  })
}

export const reTweetController = async (req: Request<any, any, bodyRetweet, any>, res: Response) => {
  const { user_id } = req.decoded_authorization as Tokenpayload
  const { parent_id, type, content, hashtags, mentions, medias } = req.body

  const { message } = await tweetsServices.reTweetService({
    parent_id,
    type,
    content,
    user_id,
    hashtags,
    mentions,
    medias
  })

  return res.json({
    message
  })
}

export const unReTweetController = async (req: Request<any, any, any, any>, res: Response) => {
  const { user_id } = req.decoded_authorization as Tokenpayload
  const { parent_id } = req.body

  const { message } = await tweetsServices.unRetweetService({ parent_id, user_id })
  return res.json({ message })
}

// export const HistoryPostController = (req: Request, res: Response) => {
//   const { user_id } = req.decoded_authorization as Tokenpayload
//   const limit = Number(req.query.limit) || 10
//   const page = Number(req.query.page) || 1
//   const {} = tweetsServices.getListHistoryPost({user_id,limit,page})

//   return res.json({
//     message: 'Get new feed SuccessFully',
//     result: {
//       tweets: result.,
//       limit: limit,
//       page: page,
//       total: result.total,
//       total_page: Math.ceil(result.total / limit) // Tính tổng số trang
//     }
//   })

// }

export const HistoryPostController = async (req: Request, res: Response) => {
  const { user_id } = req.decoded_authorization as Tokenpayload
  const limit = Number(req.query.limit) || 10
  const page = Number(req.query.page) || 1

  // Truyền đúng dạng object như service yêu cầu
  const { tweets, total, message } = await tweetsServices.getListHistoryPost({
    user_id,
    page,
    limit
  })

  return res.json({
    message,
    result: {
      tweets,
      limit,
      page,
      total,
      total_page: Math.ceil(total / limit)
    }
  })
}
